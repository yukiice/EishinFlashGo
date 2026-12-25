# Kazumi Web (Mac mini + iPad Safari PWA)

基于 `kazumi_web_ipad_spec.md` 构建的 Kazumi Web 完整复刻版：在 Mac mini 上运行本地后端（规则引擎、Playwright 视频嗅探池、HLS/MP4 流代理、SQLite 存储），iPad Safari 通过局域网或 Tailscale 访问并添加到主屏幕全屏使用。

## 快速启动

```bash
pnpm install
pnpm build
pnpm start
```

开发模式（前端热更新 + 后端监听）：

```bash
pnpm dev
```

查看 Mac mini 局域网地址（供 iPad Safari 访问）：

```bash
scutil --get LocalHostName
# iPad Safari 访问 http://<LocalHostName>.local:3100 后点击「分享 → 添加到主屏幕」
```

## 环境变量（可选 `.env`）

参考 `.env.example`：
- `HOST=0.0.0.0`、`PORT=3100`
- `DANDANAPI_APPID`、`DANDANAPI_KEY`（弹弹Play 开放平台凭证，未配置时支持导入本地 XML 弹幕）
- `KAZUMI_DATA_DIR=~/.kazumi-web`（SQLite 数据与图片缓存目录）

## 测试

```bash
pnpm test
pnpm typecheck
```
