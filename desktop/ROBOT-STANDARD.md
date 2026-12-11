# 同频 1.2.0 机器人开发接口

同频提供通用插件接口、频道授权、控制台隔离和音频通道。音乐平台的页面、登录、平台适配和播放引擎由独立插件提供。新版宿主使用原有「打开私密控制台」入口在同频内显示插件页面。

## 两种扩展边界

| 类型 | 能力 | 信任与部署 |
|---|---|---|
| 受限代码插件 | Worker、插件页面、聊天、独立存储、批准的 HTTPS 请求、通用音轨 | 导入文件夹并确认权限。Worker 无本机文件与进程权限 |
| 独立本机服务 | 通过 loopback 协议提供需要本机计算的功能，如解码或本机模型 | 可明确配对外部服务。签名的完整服务插件可一次导入，由宿主验证可信发布者后启动 |

运行在客户端房主电脑和Windows服务端的接口相同。朋友不需要安装房主的本机服务，也不需要额外映射插件端口；远程页面请求沿频道身份认证和证书校验链路发送。

## 插件文件结构与清单

```text
my-plugin/
  manifest.json
  main.js
  panel.html
  panel.css
  panel.js
  README.md
```

```json
{
  "format": "tongpin-plugin-v2",
  "runtime": "tongpin-worker-v1",
  "id": "org.example.assistant",
  "version": "1.0.0",
  "name": "我的助手",
  "entry": "main.js",
  "messageMode": "commands",
  "commands": ["!ask"],
  "commandAccess": {"!ask": "request"},
  "permissions": {"chat": true, "settings": true, "network": ["api.example.com"]},
  "privatePanel": {"fields": [{"key": "apiKey", "type": "password", "label": "你自己的API Key"}]},
  "panel": {
    "entry": "panel.html",
    "title": "助手控制台",
    "actions": [{"id": "state", "access": "view"}, {"id": "save", "access": "configure"}]
  }
}
```

交付整个目录，根目录必须含有 `manifest.json`，入口脚本和页面资源按清单里的相对路径放置。可压缩为 ZIP 供分发，使用者需要先解压，然后在机器人库选择或拖入目录，确认权限后安装。Windows 桌面端拖入时，确认后将目录移到当前账号的本机插件文件夹；通过选择按钮或远程浏览器导入时，应用会保存一份副本。已有安装继续从库中读取。最多 32 个普通资源，单文件 256 KiB，总资源 1 MiB。允许 `.js/.json/.md/.txt/.html/.css`；禁止绝对路径、路径跳转、符号链接和 Windows 保留名。ID 为 3–80 位小写字母数字点横线，字母开头。名称最多 24 字，版本用三段数字。

页面脚本使用普通IIFE或预先打包的JS；引用使用 `<script src="panel.js"></script>` 与 `<link href="panel.css" rel="stylesheet">`。宿主将包内相对资源内联并赋予一次性nonce。不支持外部CDN、动态import、内联事件属性、JS URL、任意iframe或外部图片链接。样式写在CSS文件或style标签，不使用style属性。业务Worker不支持import、require、Node、DOM、直接fetch、WebSocket或进程执行。

## 四类操作授权

| access | 客户端本机开房 | Windows服务端 |
|---|---|---|
| view | 房主或管理员 | 还需“打开插件控制台”或“管理机器人权限” |
| request | 房主或管理员（页面） | 还需“使用插件请求功能” |
| control | 房主或管理员 | 还需“控制插件运行” |
| configure | 房主 | 还需“配置插件私密信息” |

普通成员默认可发送request类聊天指令；页面本身不默认公开。`commandAccess` 声明每个聊天命令的类别，默认request；`panel.actions` 声明页面操作，最多32项。宿主以实际会话身份检查，忽略客户端伪造的actor和角色。每次调用、操作完成返回前都重查页面授权；封禁、撤权、离开频道和停止频道会阻止后续操作。不要把密钥或验证码设计成公开聊天指令。

## Worker中的实际API

- `tongpin.on('start'|'message'|'panelAction'|'trackEnd'|'resolveAudio'|'settingsAction', handler)`。每种事件一个handler。message带`id,text,user{id,name,role},room{id}`；非指定指令不会派发给commands插件。
- `await tongpin.context()`：频道和插件清单。
- `await tongpin.chat.send(text)`：最多2000字。关闭聊天提示时返回`{ok:true,muted:true}`，不影响后续指令处理。
- `await tongpin.net.request({url,method,headers?,body?})`：仅声明域名的HTTPS；重定向逐跳检查，阻止内网、本机和未声明主机。响应压缩前/后均最多8MB，请求body16KB，最多3个并发。
- `await tongpin.storage.get(key)` / `set(key,value)`：自己的账号＋插件＋频道存储，128KB；不等于电脑文件系统。
- `await tongpin.settings.get()`：本插件批准的私密字段。插件确实能够读到你提供给它的凭据，域名白名单不能保证可信插件不会把自己的凭据发给获准网站。
- `await tongpin.settings.save(values, contextId)`：只能在configure级panelAction中调用，字段必须符合privatePanel.fields。按Windows账号DPAPI保存，不随插件导出。
- `await tongpin.settings.publish({status?,qrText?})`：兼容旧版声明式私密设置。
- `await tongpin.assets.read(relativeName)`：只读包内文本。
- `await tongpin.audio.enqueue({title,url,source?,headers?,data?})` / `queue()` / `skip()` / `stop()`：通用HTTPS音轨队列，最多50首；需要audio及对应网络权限。不能采集麦克风、系统声音或绕过同频声音排除。

### 自带页面与业务通信

页面中只使用这个宿主桥：

```js
const value = await tongpinPanel.invoke('state', {filter: 'all'});
```

Worker负责业务和返回内容：

```js
tongpin.on('panelAction', async event => {
  // action来自清单；actor与contextId由宿主生成，不能相信payload里的角色。
  if (event.action === 'save') {
    await tongpin.settings.save({apiKey: String(event.payload.apiKey || '')}, event.contextId);
    return {saved: true};
  }
  return {status: 'ready'}; // 不要返回凭据或私密下载URL。
});
```

`event`含`contextId,action,payload,actor{id,name,access},room{id}`。请求最多16KB、返回512KB；每位成员每插件最多100次/分钟、2个并发；handler应在24秒内返回，长任务改用状态轮询。UI可自由设计表格、歌单、表单和布局，宿主不负责理解歌曲、模型或平台业务。敏感值只留在Worker或独立服务，不为“方便UI”返回Cookie、Token或扫码轮询密钥。

页面在独立WebView进程/profile中、opaque-origin sandbox iframe内运行。CSP使用nonce，只允许包内脚本与样式；禁止直接网络、设备、下载、弹窗和父窗口DOM访问。原生Job Object限制整个插件进程树CPU和内存；帧内/原生双心跳关闭持续无响应的窗口。业务Worker另有超时与心跳保护。限制不能消除浏览器、Windows或依赖库漏洞风险，也不是恶意代码认证。

## 可选的本机服务配对协议

普通AI API或网络机器人通常只需要net.request，不需要本机服务。

需要本机转码等能力时，可单独实现 `tongpin-connector-v1`：

1. 服务只监听127.0.0.1。外部服务由用户运行。由受信任发布者签名并通过完整性检查的插件可由宿主按需启动。
2. 生成随机256位凭据，提供`TPX1-`配对码，内容为base64url的`{port,token}`。
3. 用户在同频插件窗口的宿主配对区域填写；同频检查固定loopback `/health` 协议，不跟随重定向，凭据由宿主DPAPI保存，插件页面读不到配对码。
4. `GET /health`带`X-Tongpin-Connector`返回`{protocol:'tongpin-connector-v1'}`；`POST /rpc`接收`{method,data}`；`/events`是只读WebSocket。拒绝不正确Host、Origin、凭据和超限消息。
5. manifest声明`permissions.connector:true`及最多一个`services`标识。`tongpin.services.bind(id)`连接当前频道；`services.command(id,message.id)`仅转交真实的新聊天事件；`services.status(id)`提供公开播放状态。
6. `tongpin.connector.request(operation,payload,event.contextId)`仅在有效的panelAction上下文可用。宿主传递真实actor和access；服务仍必须独立检查每个业务动作需要的权限，不能将view身份当作账号登录权限。

宿主→服务方法为attach/detach/members/audioReady/command/playback/stop/plugin。plugin的data包含room、operation、payload、actor和plugin；最后一项不是可执行路径。服务事件支持chat/profile/state/pcm-control；PCM二进制帧为2字节大端频道UTF-8长度＋频道ID＋48kHz双声道16位PCM（通常20ms/3840字节）。状态字段、音频控制与背压示例见音乐扩展 `desktop/music-center/connector-entry.mjs` 及宿主 `desktop/plugin-connector-host.mjs`。原有播放器只展示标准化音轨、进度和队列，不包含平台API。

配对不代表沙箱化服务。原生服务能获得正常桌面程序的权限；只有签名有效且由当前宿主信任的完整包可自动启动。外部包不能通过普通 Worker 自行注册程序路径或下载执行代码。外部服务的手动配对仍兼容。服务端音乐组件在服务器上自动运行，授权管理员从自己的客户端访问控制台，不增加公网音乐端口。

## 发布画面

在清单声明 `permissions.screen` 或 `permissions.camera`，并在频道中授权相应权限。Worker 通过 `tongpin.video.publish({kind, width, height, data})` 发布单帧 VP8 数据，`kind` 为 `screen` 或 `camera`，`data` 为 Base64。画面最大 1920×1080，单帧最大 64 KiB。图像尺寸改变或接口返回 `needsKey` 时，应发送新的关键帧。用 `tongpin.video.stop(kind)` 结束共享。

## 运行权限、删除与兼容

每频道每机器人可关闭聊天提示、音频、插件网络、独立存储、私密设置和本机扩展。开关只能收紧清单，不能增加未声明能力；关闭音频/扩展会结束旧播放并清空队列。删除库插件前须先移出运行频道；删除会移除代码目录、旧版内部快照、对应私密设置/存储和配对凭据，不删除其他频道和插件。独立音乐扩展的账户资料由扩展自己管理，不因删除同频库条目自动清空。

旧v2纯JS插件仍按已实现API运行。旧官方音乐中心2.0/3.0在已登记校验值匹配时升级为3.1，同ID和频道绑定保留；用户修改过的包不会被自动覆盖。旧规则音乐解析已停用，避免宿主继续含音乐平台业务。不要声称旧插件导入后会自动获得新增接口。

## 给AI的完整前置提示词

你在为同频1.0编写机器人。请交付可直接导入的tongpin-plugin-v2/tongpin-worker-v1文件夹，至少manifest.json、main.js、README.md；需要界面时增加panel.html/panel.css/panel.js，仅交付插件文件夹。遵守本文所有大小和路径限制。显式messageMode=commands，只监听列出的!命令，commandAccess和panel.actions标明view/request/control/configure。全部业务与界面写在插件里，不要求修改客户端、服务端或硬编码平台。普通业务不得输出EXE、任意本机服务器、npm依赖或让用户关闭安全策略。

Worker仅用本文实际tongpin API，不用Node/fs/child_process/DOM/import/require/直接fetch/WebSocket。网络走显式域名白名单的HTTPS net.request；私密字段走settings，保存必须携带configure事件的contextId。页面用本地打包资源和tongpinPanel.invoke，不能连接CDN、读父窗口、采集设备、下载或读取任意电脑文件。业务事件中的actor/角色由宿主核验，不能相信payload伪造身份。不要把真实密钥写在代码、聊天、示例或UI返回值里。

给出用途、指令、必要权限、配置提示、失败和平台验证处理、停止和删除方法、最小自测以及许可证。外部API不可用时如实报错，不伪造播放、登录或AI响应，不绕过平台付费/DRM/验证码。仅确需本机原生能力时，另外说明独立服务信任边界并询问需求，不能偷偷扩大插件权限。保留通话/共享/音乐独立生命周期及排除同频声音设计。

接下来是我的需求：【在这里填写机器人需求】。

## 开发者模式与私密日志（1.0）

机器人库 → 选择目标频道 → 对应机器人的“开发者诊断”（库卡片的详情中也有入口）。可先启用模式，再添加/重载插件。机器人设置里也有开关，插件自定义控制台的宿主区域有私密诊断面板。

启用后自动检查结构、文件路径、脚本语法和声明权限；同时报告原生组件、Worker最近心跳、所需本机服务是否已配对。语法检查只编译不在Node宿主执行；“通过”不等于已经验证外部API或全部业务。真实语法错误、事件异常、接口拒绝、超时、Worker错误和自定义页面异常会进入诊断，停止实例后仍可在库里查看本次运行的最近日志。

`await tongpin.debug.log('说明')` 可写调试信息；Worker的console.log/info/warn/error也会转入此私密日志。模式未开启时不会为普通console输出发起日志RPC；宿主仅保留一条限量的最近异常供后续开启模式排查。每实例最多100行，宿主最多64组，不写到频道聊天。宿主不会自动记录请求体或配置内容，已知私密字段与URL查询参数会脱敏。开发者仍不应主动打印密钥；脱敏不是识别所有秘密的保证。

服务端查看开发者诊断需要“管理机器人权限”＋“配置插件私密信息”，普通频道管理员不能仅凭身份牌读取。可重新检查、清空、关闭模式；关闭及删除插件会清理对应日志。开发者模式不放宽CSP、网络、文件或程序执行权限。

## 发送文件与图片（1.0）

清单增加 `permissions.files:true`，并由使用者确认；机器人设置可单独关闭。API为：

```js
await tongpin.files.send({name:'report.bin',data:btoa('generated data')});
await tongpin.files.sendImage({name:'result.png',url:'https://images.example.com/result.png'});
// 等价别名：tongpin.chat.sendFile / tongpin.chat.sendImage
```

输入只允许name和url/data二选一；不接受本机路径、不读取用户文件。data是base64，最多32768个字符（约24KB原始数据）；大附件用HTTPS URL，必须在permissions.network声明目标域名，并保持网络权限开启。下载地址与重定向执行同样的公网/SSRF检查。文件内容与解压后均最多8MB，同时全宿主最多2个机器人附件处理；每插件每宿主每小时最多20次发送尝试、64MB下载/文件预算，失败尝试也会计入，重启不能绕过额度。

send支持任意附件格式；sendImage另核验PNG/JPEG/GIF/WebP文件内容，不因扩展名是.png就当作图片。附件以机器人身份进入现有聊天、文件管理与七天保留规则；不自动永久保存、不自动执行。图片/文件权限撤回或机器人停止会取消在途上传。普通成员自己的上传规则不由这个插件限额改变。

若文件URL需要特殊授权，请让开发者使用正常的短期签名下载地址；不要通过任意本机代理、文件路径或关闭域名校验绕过接口边界。

## 可信组件的完整控制台（1.1.1）

受限插件自带HTML仍使用上文的opaque-origin iframe，不放宽CSP、设备、网络或进程权限。只有随发行包登记的原生服务可提供完整Web控制台；清单在panel中增加`service`，值必须同时出现在permissions.services，且connector为true。普通插件不能靠填写一个任意服务名来启动程序或获得完整页面的信任级别。

原生组件通过已配对的loopback协议接收`consolePage`，operation为open/http/events。宿主发送真实actor及view/request/control/configure能力，每次请求与响应后重新核验频道、成员、机器人状态与权限；请求正文不能覆盖actor、room或operation。组件必须独立限制其业务路由、频道目标和配置权限。open只返回本服务相对initialPath；http返回status/contentType/base64 body；events返回只含获授权频道的状态。宿主不把组件Cookie、配对凭据、程序路径交给页面。

同频用一次性入口及独立HttpOnly会话呈现页面。音乐组件直接使用原有Vue完整页面，只有传输base适配，不由宿主重写音乐界面；组件源码、样式、平台适配和路由授权位于desktop/music-center。平台账号由服务器共用，控制台界面显示的同频成员身份不同，不代表登录了多份音乐账号。

服务端授予“管理机器人权限”或“打开插件控制台”可查看；点歌、播放控制、平台登录及设置仍分别检查musicRequest/musicControl/musicLogin。普通成员默认不可访问。原生组件不是恶意插件鉴定或系统级沙箱，不能声称任何插件都绝对安全。

## 内嵌可信控制台（1.1.2）

1.1.1的可信音乐控制台使用独立窗口。1.1.2改为机器人库内嵌显示；音乐页面、业务和账号登录仍位于可信音乐组件，不由普通Worker或宿主界面实现。原Vue页面保留，所用76个MDI图标随包加载，设置齿轮同时显示文字，平台登录入口位于“设置 → 音乐平台”。

只有发行包登记的可信服务能使用此路径。Windows宿主创建仅监听127.0.0.1的独立页面origin，打开结果带`embeddedConsole:{url,ticket,title}`，由宿主RobotPanel显示。一次性入口换取路径限定的HttpOnly会话；每次请求继续通过已授权频道身份与组件路由校验。页面与同频主窗口跨origin，不能读取父DOM或`window.tongpin`。返回机器人库或关闭页面会释放控制台会话；音乐机器人的播放生命周期独立。

Linux远程网页管理端通过已登录的管理代理在管理页面内显示可信组件，不要求用户另开音乐端口。该代理与管理页同origin，只供发行包可信组件使用，不能把它描述成普通第三方页面的沙箱。普通插件使用内嵌页面里的 opaque iframe 和受限 Worker，清单不能自行提升信任等级。

服务端的`robotManage`或`musicConsole`只授予查看入口，`musicRequest`、`musicControl`、`musicLogin`分别控制点歌、播放操作、平台登录及配置。管理员使用同一服务端保存的音乐账号和播放器；同频显示的成员身份不建立另一份平台账号。旧`music-center/账号ID`资料继续使用；平台凭据过期仍须重新验证，不能用“资料保留”宣称登录永久有效。

当前Windows运行环境要求Windows 10 / Windows Server 2016及更新的64位系统。Server 2019满足运行环境的系统版本要求；本版没有Server 2012兼容运行时。插件作者不应通过跳过操作系统检查、替换不受信任运行时或关闭隔离来声称兼容。

## 1.2.0 共享歌单控制

音乐中心 3.1.1 的插件格式与私密控制台入口不变，随宿主更新的可信音乐组件提供 `queueEditing`、`playMode` 和包含编辑修订号的 `queueVersion`。客户端一起听使用宿主 `roomMusic` 接口；普通插件无需依赖这些第一方实现细节。通用 `tongpin.audio` 接口保持兼容。

宿主控制新增 `remove(index)`、`clear`、`move(index,to)`、`mode(mode)`，均需当前 `queueVersion`；索引从零开始。模式为 `seq/single/random/loop/rloop`。接口必须在已认证频道会话下重新核验房主/管理员及服务端 `musicControl` 权限，插件不得通过伪造角色取得权限。过期修订号拒绝执行并要求刷新。`single` 只重复自然结束，主动下一首仍前进。页面收到失败时不能仅在本地假装删掉歌曲。

## 1.5.0 个人接收音质

个人音质偏好、编码分档、接收确认与网络提示由宿主管理，不属于插件的播放控制权限。任何听众均可选择自己的 64/128/256/320 kbps 目标，不能代替房主或管理员操作共享歌单。通用 `tongpin.audio`、插件 manifest 与控制台接口未变；开发者无需在 Worker 内复制编码器或读取其他听众的网络信息。1.5.0 的个人音质要求相关宿主支持分档协议；旧版保持兼容单轨。

可信音乐中心仍由插件及其登记组件提供平台页面与登录，本版不把业务迁回客户端。频道播放遵循组件配置的音源质量，不再统一覆盖成 standard；插件/平台只能提供其账号真正有权取得的音源，不得宣称提码率能还原低质量源或绕过会员限制。SQ 为高码率 Opus，不能在插件描述中称成端到端无损。

1.5.1 调整宿主分档策略：优先保留听众手动选择的档位，播放器欠载不再直接触发强制降档，实际持续拥堵仍提示用户并保留通话优先。插件 manifest、通用音频接口和可信组件控制台接口均未改变；音乐中心插件仍为 3.1.1，无需重新导入。频道主机也需要升级才能应用新的转发策略。


## 1.8.3 版自带私密控制台

插件可以把界面放进独立目录，例如 `private-console/index.html`、`private-console/panel.css` 和 `private-console/panel.js`。在清单的 `panel.entry` 指向 HTML，`panel.title` 填标题，`panel.actions` 列出页面调用与相应权限。HTML 使用相对路径引用同目录资源，通过 `tongpinPanel.invoke` 调用 Worker。导入文件夹后，频道中的「打开私密控制台」会在同频内显示这个页面。正常插件继续按前文的文件限制与隔离权限运行。

发行版登记的可信服务可另外声明 `panel.webRoot`，例如 `"console"`，并在目录下提供 `index.html` 和完整 Web 构建资源。普通 Worker 仍使用原入口，页面经现有的私密控制台授权后读取插件包内的资源，业务 API 走原组件接口。此模式要求服务名、插件 ID 和完整插件 SHA-256 都与发行清单相符。普通开发者的自定义页面使用 `panel.entry`。

完整控制台包最多 64 个文件，控制台单个资源最多 512 KiB，文件映射 JSON 最多 1.5 MiB，完整包最多 2 MiB。HTML、JS、CSS、JSON、SVG 和 Web Manifest 使用 UTF-8。PNG、ICO、JPEG、WebP 和 WOFF2 在包内用 Base64 表示，导入文件夹时按原始格式读取。目录外的 Worker 与文本资源保持原限制。如需分发，可压缩整个插件目录为 ZIP，解压后导入。


## 带本机服务的完整插件包（同频 1.8.5）

带 `panel` 或 `privatePanel` 的插件必须附带可验证的发布者签名。开发者可使用上述通用连接协议，也可发布包含自带控制台和服务的文件夹。根目录额外带 `service-package.json` 和 `service-runtime.zip`。两者与 `manifest.json` 一起导入。服务 ZIP 根目录入口固定为 `service.cjs`，通过 Node IPC 返回 `{ready:true,code:"TPX1-..."}`。收到 `{close:true}` 或宿主 IPC 断开时关闭程序和子进程。宿主提供独立数据目录 `TONGPIN_EXTENSION_HOME`；服务只监听 127.0.0.1。Web 控制台资源由插件文件提供，业务请求通过已经过身份校验的 `consolePage` 服务接口返回。

`service-package.json` 采用 `tongpin-service-package-v1`。签名输入为 UTF-8 的 JSON 数组 `[format,publisher,plugin,service,pluginSha,archiveSha,bytes,media]`，Ed25519 签名使用 base64url。发布者指纹是 Ed25519 SPKI DER 的 SHA-256。pluginSha 为通过 `robotPackage` 规范化后的插件 SHA-256，archiveSha 为服务 ZIP 的 SHA-256。宿主检查签名、哈希、清单一致性、归属、权限、路径与体积。保留私钥于发布者控制的密钥存储。服务器或本机操作者可核对指纹后，把可信发布者的公钥加入数据目录的 `extension-trust.json` 并重启，格式为 `{"指纹":"PEM 公钥"}`。安装确认会标明原生服务拥有运行账号的权限。签名验证的是来源和完整性，原生服务仍需审核代码和依赖。

普通第三方插件无需签名即可使用受限 Worker 接口。能运行任意本机代码的原生服务不享有 Worker 的沙箱限制。远程成员使用频道授权访问控制台，不直接访问服务端口。请从发布者获取原生插件完整发行包。

仅提供控制台的插件使用 `tongpin-panel-package-v1` 签名格式。service 和 archiveSha 为空字符串，bytes 为 0，media 为 false，只添加 `service-package.json`。可运行 `node desktop/sign-plugin-panel.mjs <插件目录> <Ed25519 私钥 PEM>`。命令把签名写入插件目录，并输出供管理员登记的公钥 JSON。用户导入时检查发布者指纹并确认权限。页面或清单改动后必须重新签名。

Linux 网页管理端仅允许发行版预置信任的签名发布者使用完整服务控制台。其他开发者可以用签名的隔离 Worker 控制台和公开本机连接协议。这样普通插件页面无法访问 Linux 管理页的 DOM 或权限令牌。
