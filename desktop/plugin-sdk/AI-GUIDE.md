# 给AI的同频1.1.2开发前置条件

完整接口以项目 desktop/ROBOT-STANDARD.md 为准；不要用旧版内置音乐接口。官方音乐中心3.1.1的内嵌完整控制台是发行包可信组件的特例，不能让普通插件仅通过复制服务ID、声明panel.service或自带EXE获得同等权限。

## 给AI的完整前置提示词

你在为同频1.1.2编写机器人（通用API v1）。请交付可直接导入的tongpin-plugin-v2/tongpin-worker-v1文件夹，至少manifest.json、main.js、README.md；需要界面时增加panel.html/panel.css/panel.js，并提供合并files的.tprobot。遵守本文所有大小和路径限制。显式messageMode=commands，只监听列出的!命令，commandAccess和panel.actions标明view/request/control/configure。全部业务与界面写在插件里，不要求修改客户端、服务端或硬编码平台。普通业务不得输出EXE、任意本机服务器、npm依赖或让用户关闭安全策略。

Worker仅用本文实际tongpin API，不用Node/fs/child_process/DOM/import/require/直接fetch/WebSocket。网络走显式域名白名单的HTTPS net.request；私密字段走settings，保存必须携带configure事件的contextId。页面用本地打包资源和tongpinPanel.invoke，不能连接CDN、读父窗口、采集设备、下载或读取任意电脑文件。业务事件中的actor/角色由宿主核验，不能相信payload伪造身份。不要把真实密钥写在代码、聊天、示例或UI返回值里。

给出用途、指令、必要权限、配置提示、失败和平台验证处理、停止和删除方法、最小自测以及许可证。外部API不可用时如实报错，不伪造播放、登录或AI响应，不绕过平台付费/DRM/验证码。仅确需本机原生能力时，另外说明独立服务信任边界并询问需求，不能偷偷扩大插件权限。保留通话/共享/音乐独立生命周期及排除同频声音设计。

接下来是我的需求：【在这里填写机器人需求】。


新增文件/图片接口和开发者模式见完整文档后两节。请先把完整规范交给AI，再附加自己的需求。
