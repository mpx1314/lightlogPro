# 衡记 · 健康与好物账本

Apple 风格的个人健康管理与物品折旧记账应用，支持本地 SQLite 存储、AI 趋势合理性分析、Excel 导入导出、`supermj.cn` 云端同步接口预留，以及通过 GitHub Actions 云端自动构建 Android APK。

## 核心功能

- **今日健康记录**：记录体重（支持 `kg` / `市斤` 切换），根据记录时间自动识别早餐、午餐、晚餐、加餐时段（支持手动微调），填写饮食内容与备注，实时展示目标进度与 BMI。
- **趋势与 AI 分析**：切换至「趋势」页时自动调用服务端 `/api/analyze` 分析近期体重与饮食；提供近 7 天日均趋势曲线、近 4 周滚动均值对比柱状图，以及基于每周 `0.4%–1.0%` 安全区间的下降合理性评估。
- **时间节点打卡**：独立打卡页面，一键记录当前时间节点、体重快照与备注，自动归档当时的趋势评估与判断理由，支持随时回看历次节点。
- **好物折旧账本**：记录物品名称、价格、购买日期、分类与备注；支持拍照或选图后在端侧通过 Canvas 自动压缩画质并保存缩略图（显示压缩前后体积）；实时计算已持有天数与折算日均成本，支持搜索、分类筛选、排序与编辑删除。
- **本地 SQLite 与 Excel 互通**：内置真实 `sql.js`（WASM SQLite），数据持久化于本地 IndexedDB，支持导出 `.sqlite` 备份；支持导入兼容 `weight_data.xlsx` 常见中英文表头的 Excel 文件（含预览映射），以及导出包含「体重饮食记录」「时间节点分析」「好物折旧记录」三工作表的 `.xlsx` 与标准模板。
- **云端同步预留（supermj.cn）**：内置 `POST /api/v1/sync/push` 一键上传、`POST /api/v1/sync/pull` 增量拉取客户端、JSON 载荷导出与可复制的接口规范。

## 项目结构

```text
.
├── .github/workflows/android.yml   # GitHub Actions 自动编译 Debug APK
├── capacitor.config.json           # Capacitor Android 打包配置
├── docs/
│   ├── ANDROID_BUILD.md            # Android APK 云端构建说明
│   └── SYNC_API_SPEC.md            # supermj.cn 后端同步接口规范
├── server.ts                       # Express 服务端（含 /api/analyze）
├── src/
│   ├── components/                 # 健康 / 趋势 / 节点 / 好物 / 数据 页面组件
│   ├── db/                         # sql.js SQLite 数据库与默认示例数据
│   ├── types/                      # 共享 TypeScript 类型定义
│   └── utils/                      # 纯逻辑计算、图片压缩、Excel 与同步客户端
└── package.json
```

## 本地运行与测试

```bash
# 安装依赖
npm install --legacy-peer-deps

# 启动开发服务器（默认端口 3000）
npm run dev

# 构建前端静态产物
npm run build

# 运行纯逻辑单元测试
npx --yes tsx --test src/utils/domain.test.ts

# TypeScript 类型检查
npm run lint
```

如需在本地启用 AI 分析，请参照 `.env.example` 配置环境变量 `GEMINI_API_KEY`（请勿提交真实密钥到仓库）。

## Android APK 云端编译（GitHub Actions）

无需在本地安装 Android Studio / SDK。将代码推送到 GitHub `main` 分支后，工作流会自动完成：

1. 安装依赖并执行 `npm run build` 生成 `dist/`
2. 安装 Capacitor 8 并动态生成/同步 `android/` 工程
3. 使用 Java 21 + Gradle 执行 `./gradlew assembleDebug --no-daemon`
4. 上传构建产物 `app-debug-apk`（保留 30 天）

下载方式：

- **网页下载**：打开仓库 `Actions` 页面 → 点开成功运行记录 → 底部 `Artifacts` 下载 `app-debug-apk`
- **命令行下载（Windows PowerShell 7）**：

```powershell
gh run list --limit 3
gh run watch
gh run download <run-id> -n app-debug-apk
```

更多说明请参阅：

- [docs/ANDROID_BUILD.md](docs/ANDROID_BUILD.md)
- [docs/SYNC_API_SPEC.md](docs/SYNC_API_SPEC.md)
