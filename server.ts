import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT || 3000);

app.use(express.json({ limit: '2mb' }));

function createGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('缺少 GEMINI_API_KEY 环境变量，请在 Settings > Secrets 中配置。');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, hasGeminiKey: Boolean(process.env.GEMINI_API_KEY) });
});

app.post('/api/analyze', async (req, res) => {
  try {
    const { logs, targetWeightKg, heightCm, pace } = req.body ?? {};
    if (!Array.isArray(logs) || logs.length === 0) {
      return res.status(400).json({ error: '至少需要一条体重记录才能进行分析。' });
    }

    const ai = createGeminiClient();

    const compactLogs = logs.slice(-28).map((l: Record<string, unknown>) => ({
      date: l.dateKey,
      time: typeof l.recordedAt === 'string' ? l.recordedAt.slice(11, 16) : '',
      weightKg: l.weightKg,
      meal: l.mealType,
      food: l.foodNote || '',
      note: l.note || '',
    }));

    const prompt = [
      '请根据以下用户的近期体重、饮食记录及预计算的周趋势数据，输出严谨、温和、可执行的结构化中文健康分析。',
      `目标体重: ${targetWeightKg ?? 68} kg，身高: ${heightCm ?? 175} cm`,
      `当前预评估周变化: ${JSON.stringify(pace ?? {})}`,
      `近期记录 (最近${compactLogs.length}条): ${JSON.stringify(compactLogs)}`,
      '要求：',
      '1. headline 用一句简洁的话概括本周状态（不超过 18 个字）。',
      '2. assessmentLevel 只能是 optimal / slow / fast / rebound / baseline 之一。',
      '3. summary 说明近 1 周与近 4 周的体重趋势对比（不超过 80 个字）。',
      '4. reason 结合饮食内容与下降速度（0.5%-1.0%/周为健康区间）给出判断理由（不超过 110 个字）。',
      '5. suggestions 给出 3 条具体、生活化的中文建议（每条不超过 30 个字）。',
      '6. 不要使用医疗诊断口径，语气像一线健康应用里的贴心分析报告。',
    ].join('\n');

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: prompt,
      system_instruction:
        '你是专业的个人健康与饮食趋势分析师，只返回合法 JSON，语言自然简洁，避免夸大和焦虑营销。',
      generation_config: {
        thinking_level: 'low',
      },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            headline: { type: 'string' },
            assessmentLevel: {
              type: 'string',
              enum: ['optimal', 'slow', 'fast', 'rebound', 'baseline'],
            },
            summary: { type: 'string' },
            reason: { type: 'string' },
            suggestions: {
              type: 'array',
              items: { type: 'string' },
            },
          },
          required: ['headline', 'assessmentLevel', 'summary', 'reason', 'suggestions'],
        },
      },
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      return res.status(502).json({ error: 'AI 分析返回为空，请稍后重试。' });
    }

    const parsed = JSON.parse(rawText);
    return res.json({
      headline: String(parsed.headline || '已完成趋势分析'),
      assessmentLevel: parsed.assessmentLevel || pace?.level || 'baseline',
      summary: String(parsed.summary || ''),
      reason: String(parsed.reason || ''),
      suggestions: Array.isArray(parsed.suggestions)
        ? parsed.suggestions.slice(0, 3).map((s: unknown) => String(s))
        : [],
      modelUsed: 'gemini-helium',
      generatedAt: new Date().toISOString(),
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : '分析请求失败';
    const isMissingKey = message.includes('GEMINI_API_KEY');
    console.error('[api/analyze error]', message);
    return res.status(isMissingKey ? 503 : 500).json({ error: message });
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Hengji server running at http://localhost:${PORT}`);
  });
}

startServer();
