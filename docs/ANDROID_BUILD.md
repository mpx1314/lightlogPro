# Android APK 云端打包说明（GitHub Actions）

本地 Windows 11 无需安装 Android Studio / SDK，直接通过 GitHub 云端 `ubuntu-latest` 完成编译并下载 APK。

## 推送与触发步骤（PowerShell 7）

```powershell
# 1. 初始化并推送到 GitHub 公开仓库（公开仓库 Actions 免费不限量）
git init
git branch -M main
git add .
git commit -m "init hengji android app"
git remote add origin git@github.com:mpx1314/<你的仓库名>.git
git push -u origin main

# 2. 使用 gh CLI 查看构建进度与下载 APK
gh run list --limit 3
gh run watch
gh run download <run-id> -n app-debug-apk
```

## 注意事项

1. **AI 接口地址**：Android 离线 APK 无法直接访问本地 Express 路由 `/api/analyze`，上线后端 `supermj.cn` 后请将 `/api/analyze` 转发至你的服务端或免费大模型网关（切勿把私钥打包进前端或公开仓库）。
2. **Excel 历史数据导入**：将本机 `D:\xwechat_files\wxid_pg1l6esc9yhf22_26ca\msg\file\2026-10\weight_data.xlsx` 传入手机后，打开 App 的「数据」页点击「导入 Excel 文件」，会自动识别表头并预览后写入本地 SQLite。
3. **Release 正式签名**：如后续需要 Release 签名包，可将 keystore 转 base64 存入 GitHub Secrets，切勿提交 keystore 到 git 仓库。
