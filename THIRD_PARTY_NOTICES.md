# Third-party notices / 第三方说明

声栖项目代码采用 GPL-3.0-only，全文见 `LICENSE`。园丁社长（shezhang520）主导，ChatGPT 辅助开发。第三方组件按各自的许可证和原始署名分发。

| 组件 | 用途 | 许可及来源 |
| --- | --- | --- |
| Node.js 24.22.1 | 桌面本机运行时 | Windows 使用经官方 SHA-256 核对的发行文件。MIT 及内含第三方许可见 `desktop/licenses/Node-LICENSE.txt`；[固定版本源代码](https://nodejs.org/dist/v24.22.1/node-v24.22.1.tar.xz)。 |
| Playwright Core 1.64.1 | Linux 机器人浏览器和客户端的网页视频识别 | Apache-2.0；原始 `LICENSE`、`NOTICE` 随 `node_modules/playwright-core` 提供，Linux 包另有单独的许可副本。Windows 使用已安装的 Microsoft Edge 或 Google Chrome。Linux 依赖可从官方安装 Chromium。 [Playwright](https://github.com/microsoft/playwright) |
| VS Code 图标与样式 / Codicon | Playwright 自带工具界面。三处 `codicon*.ttf` 与 Playwright 1.64.1 上游字体一致 | 版权归 Microsoft Corporation 及相应贡献者。保留 Playwright 固定版本内的 VS Code MIT 声明 `Playwright-VSCode-MIT.txt`。Codicons 原项目的图标内容按 CC BY 4.0、代码按 MIT 提供。[Playwright 内的出处](https://github.com/microsoft/playwright/tree/v1.64.1/packages/web/src/third_party/vscode) · [微软 Codicons](https://github.com/microsoft/vscode-codicons) · [CC BY 4.0 许可及免责声明](https://creativecommons.org/licenses/by/4.0/legalcode) |
| xterm.js 6.0.0 / addon-fit 0.11.0 | Linux 网页交互终端 | MIT；Linux 包 `runtime/licenses/xterm-LICENSE.txt`、`xterm-fit-LICENSE.txt`；https://github.com/xtermjs/xterm.js 。精确依赖在 `linux/pnpm-lock.yaml`。 |
| hls.js 1.7.4 | 一起看 HLS 流解析、解码调度与清晰度选择 | Apache-2.0 及内含第三方署名；`desktop/licenses/hls.js-Apache-2.0.txt`、`hls.js-1.7.4-NOTICE.txt`，https://github.com/video-dev/hls.js 。运行于客户端独立媒体缓冲，不提供 DRM 解密。 |
| htmlparser2 12.0.0 | 读取普通网页声明的公开视频来源 | MIT；`domelementtype`、`domhandler`、`domutils`、`entities` 使用 BSD-2-Clause，`dom-serializer` 使用 MIT。版本见 `desktop/package-lock.json`，原始署名及许可随 `desktop/licenses/` 分发。 [htmlparser2](https://github.com/fb55/htmlparser2) |
| fflate 0.7.5 | 将机器人插件文件夹打包为 ZIP 下载 | MIT，Arjun Barrett；`desktop/licenses/fflate-LICENSE.txt`，https://github.com/101arrowz/fflate |
| React / ReactDOM | 客户端界面 | MIT；`desktop/licenses/React*-LICENSE.txt`，https://github.com/facebook/react |
| Vinext | 页面构建 | MIT；`desktop/licenses/Vinext-LICENSE.txt`，https://github.com/cloudflare/vinext |
| TailwindCSS / tw-animate-css / shadcn CSS | 页面样式 | MIT；`desktop/licenses/TailwindCSS-LICENSE.txt`、`tw-animate-css-LICENSE.txt`、`shadcn-LICENSE.txt` |
| Next.js | 页面接口与构建兼容 | MIT；`desktop/licenses/Next-LICENSE.txt`，https://github.com/vercel/next.js |
| Lucide | 界面线形图标 | ISC；`desktop/licenses/Lucide-LICENSE.txt`，https://lucide.dev/ |
| ws / selfsigned 与密码依赖 | 连接、证书 | 各包 MIT、BSD 等；`desktop/licenses/`、锁文件 |
| Microsoft Edge WebView2 SDK 1.0.4314.35 | Windows 窗口的 loader、Core 和 WinForms DLL | 固定 NuGet SDK 包的 BSD-3-Clause 许可文本与第三方说明随 DLL 保留，见 `desktop/licenses/Microsoft-WebView2-*`。系统另行安装的 WebView2 Evergreen Runtime 适用 Microsoft 的独立条款。https://www.nuget.org/packages/Microsoft.Web.WebView2/1.0.4314.35 |
| qrcode-generator | 本地二维码 | MIT，Copyright 2009 Kazuhiko Arase；`desktop/vendor/qrcode-generator.LICENSE.txt`，https://github.com/kazuhikoarase/qrcode-generator |
| Acorn 8.19.0 | 检查机器人脚本语法，识别普通网页里标准播放器的直接来源声明 | MIT；`desktop/licenses/Acorn-LICENSE.txt`。[Acorn 源码](https://github.com/acornjs/acorn/tree/8.19.0) |
| RNNoise / @jitsi/rnnoise-wasm 0.2.1 | 麦克风的本机降噪 | Xiph.Org 的 BSD-3-Clause 与 Jitsi 包的 Apache-2.0，见 `desktop/licenses/Xiph-RNNoise-COPYING.txt`、`Jitsi-rnnoise-wasm-0.2.1-LICENSE.txt`。[RNNoise](https://github.com/xiph/rnnoise) · [Jitsi 包](https://www.npmjs.com/package/@jitsi/rnnoise-wasm/v/0.2.1) |
| Tesseract.js 7.0.0、Tesseract.js Core 7.0.0 及 tessdata_fast 4.1.0 | 本机图片文字识别，英、中、日文模型 | Apache-2.0 及上游署名见 `public/attachment-ocr/` 内的许可文件。[引擎封装](https://github.com/naptha/tesseract.js/tree/v7.0.0) · [核心](https://github.com/naptha/tesseract.js-core) · [模型](https://github.com/tesseract-ocr/tessdata_fast/tree/4.1.0) |
| Twemoji Country Flags | Windows 标题栏位置卡片的旗帜 | 字形来自 Mozilla 基于 Twemoji 制作的子集，保留 CC BY 4.0 等上游说明，见 `desktop/licenses/Twemoji-Country-Flags.txt`。[Twemoji 图形](https://github.com/twitter/twemoji) · [旗帜字体](https://github.com/talkjs/country-flag-emoji-polyfill) |
| GeoNames | 本机城市索引 | `desktop/weather-cities.tsv` 按应用需要精简列并筛选城市，数据适用 CC BY 4.0。[GeoNames 数据和许可](https://www.geonames.org/export/) |
| date-holidays 3.39.1 与日历依赖 | 离线地区节日 | 库代码 ISC，节日数据 CC BY-SA 4.0，保留上游注明的派生数据来源和 `desktop/licenses/calendar/` 内的声明。[date-holidays 源码、配置和数据](https://github.com/commenthol/date-holidays/tree/v3.39.1) |

完整 npm 精确版本以 package-lock / pnpm-lock 文件为准。锁文件记录各构建依赖的精确版本。开发工具不等于随 EXE 分发的代码；`node_modules` 不放进 GitHub 源码仓库。

Linux 服务端 另由 Ubuntu / Debian 软件源安装 Python、FFmpeg 和系统依赖，Node.js 由官方固定版本与 SHA256 安装。它们的二进制不在 Linux 压缩包中；安装后各自许可仍适用。终端桥接代码为声栖新增 GPL-3.0-only 源码，不包含 Xshell 程序。

发行包包含声栖生成的提示音和上述第三方工具界面的图标字体。平台名称用于说明兼容用途，歌曲、视频及平台素材仍由各自的权利人授权。

完整核对范围和发布条件见 `docs/许可证核对.md`。

联网天气在设置开启后使用 Open-Meteo 与 MET Norway，显示数据归属。各服务有独立用量和使用条件。默认仅根据 Windows 或时区取得本地参考位置。按公网 IP 估算城市由使用者单独开启。[Open-Meteo 条款](https://open-meteo.com/en/terms) · [MET Norway 条款](https://api.met.no/doc/TermsOfService) · [IPWhois 条款](https://ipwhois.io/terms)
