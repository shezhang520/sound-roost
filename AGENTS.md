# 同频项目约定

为本项目新增或修改机器人时，先阅读 `desktop/ROBOT-STANDARD.md`，新机器人使用 `tongpin-plugin-v2` / `tongpin-worker-v1` 文件夹和通用API，示例在 `desktop/plugin-sdk`。对外只交付插件文件夹，ZIP 须先解压。用 `desktop/robot-format.mjs` 校验。兼容旧 `tongpin-robot-v1` / `tongpin-actions-v1`，旧示例 `desktop/robot-example.tprobot` 不再扩展平台硬编码动作。这是用户要求统一的后续机器人格式。

保留 `desktop/AUDIO-DESIGN.md` 中已经验证的声音隔离设计：不能恢复捕获全部系统声音的回退；同频及其机器人播放树必须被排除。麦克风、共享屏幕、一起听、机器人音频生命周期保持独立。

好友身份码不是网络地址。没有已部署的固定联络服务时，不能声称失效的临时 P2P 入口可以自动恢复。平台音乐适配失败需如实显示，不能把外部接口可用性当成已经保证的产品能力。

测试清理：新增需要解压运行环境、WebView 配置或生成音频的测试，必须使用独立的 mkdtemp 目录，在 finally 中先关闭本测试拥有的子进程和服务，再校验绝对路径边界并删除测试目录。保留验证结果与必要截图，不长期保留整套测试运行环境。禁止清理真实 AppData 账号、频道和插件数据来代替测试清理。
