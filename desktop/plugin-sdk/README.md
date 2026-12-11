# 同频 1.8.5 插件 SDK（API v1）

完整规范：desktop/ROBOT-STANDARD.md；编辑器参考：api.d.ts；AI前置提示词：AI-GUIDE.md。

可从 `hello-bot` 复制最小命令插件，从 `extensions/assistant-example` 参考私密配置页面。需要启用私密控制台时，按开发规范为完整插件签名。音乐中心 3.3.0 是单独分发的插件。

只有清单中的!指令触发默认命令模式。插件库导入后选择目标频道并添加；修改后重新载入、移出再添加。先在测试频道开启开发者诊断，检查语法、Worker心跳、私密日志。检查不是杀毒认证，不应打印密钥。

文件/图片API：permissions.files=true，然后tongpin.files.send/sendImage({name,data或url})。HTTPS需要域名权限；8MB、每小时20次/64MB和七天保留规则见完整文档。

交付包含 `manifest.json` 的完整插件文件夹。ZIP 可用于分发，导入前先解压。插件可通过现有 API 独立升级，新增宿主权限需要更新客户端或服务端。

hello 示例的 MIT 许可保留在 `LICENSE.txt`。同频宿主代码按 GPL-3.0-only 提供。
