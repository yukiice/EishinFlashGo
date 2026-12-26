# Kazumi Web (Mac mini + iPad Safari PWA)

Mac mini 上的服务负责运行规则引擎、解析视频、代理 HLS/MP4 流并用 SQLite 保存观看记录。iPad 可以通过 Safari 访问并添加到主屏幕。

## 快速启动

准备 Node.js 和 pnpm，首次安装时为 Playwright 安装 Chromium。

```bash
pnpm install
pnpm exec playwright install chromium
pnpm build
pnpm start
```

默认仅在本机开放，浏览器访问 `http://127.0.0.1:3100`。开发模式可在首次构建后运行 `pnpm dev`，前端开发服务器默认监听 `127.0.0.1:5173`。

## 在 iPad 上访问

1. 在项目根目录创建或编辑 `.env`。将 `HOST` 设为 Mac 的局域网或 Tailscale IP。若要监听所有 IPv4 网卡，可设为 `0.0.0.0`。
2. 设置 `KAZUMI_ACCESS_PASSWORD`，使用独立的强密码。例如运行 `openssl rand -hex 24`，将结果填入该变量。请勿提交 `.env`。
3. 重启服务。在 iPad Safari 中访问 `http://<Mac 的 IP>:3100`，输入用户名 `kazumi` 和设置的密码，然后选择“分享 → 添加到主屏幕”。

服务对页面、API 和媒体请求使用 HTTP Basic 认证。设置密码后本机也需要登录。非本机监听地址缺少密码时，服务会拒绝启动。升级前如果已设置 `HOST=::` 或 `HOST=0.0.0.0`，请先补上密码或改回本机地址。旧版 launchd 配置中的 `HOST` 会覆盖 `.env`，请同步修改或移除。

**普通 HTTP 不加密密码或播放内容。** 建议通过 Tailscale 加密连接或配置 HTTPS，并限制可访问的设备。不要将服务直接暴露到公网。

## 其他环境变量

参考 `.env.example`。

- `PORT=3100` 为服务端口。
- `DANDANAPI_APPID` 和 `DANDANAPI_KEY` 为弹弹Play 开放平台凭证。未配置时仍可导入本地 XML 弹幕。
- `KAZUMI_DATA_DIR=~/.kazumi-web` 为 SQLite 数据和图片缓存目录。

## 测试

浏览器测试加载 `apps/web/dist`，修改前端后请先重新构建。

```bash
pnpm build
pnpm test
pnpm typecheck
```
