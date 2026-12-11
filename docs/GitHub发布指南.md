# 声栖 2.0.8 的 GitHub 发布流程

这份教程写给仓库维护者。你需要用自己的 GitHub 账号登录，选定仓库，确认公开内容，然后发布正式 Release。下面用仓库名 **sound-roost**、默认分支 **main**、标签 **v2.0.8** 演示。

| 在哪里 | 放什么 | 用哪个文件 |
| --- | --- | --- |
| 仓库的 **Code** 页 | 对应源码、三语 README、截图、构建说明和许可证 | 解压 `Sound-Roost-2.0.8-Source.zip`，上传里面项目根目录的内容 |
| 仓库的 **About** 区 | 项目一句话介绍、搜索主题 | 使用交付目录外层的《GitHub 页面文案》 |
| 仓库的 **Releases** 页 | 下载包、对应源码 ZIP、许可证、SHA-256 文件 | 直接上传交付目录中 **Release-uploads** 下的文件 |
| 新建 Release 的正文 | 中英日发布介绍，附实机截图 | 粘贴交付目录外层的 `GitHub-Release-2.0.8.md` 原文 |

## 1. 准备仓库源码

1. 解压 `Sound-Roost-2.0.8-Source.zip`。进入内部 `gardener-sound-roost-2.0.8` 目录，看到 `README.md`、`LICENSE`、`app` 和 `desktop` 后就到了项目根目录。
2. 在 GitHub 账号的 **Settings → Emails** 复制自己的 `noreply` 地址，建议同时开启隐藏邮箱和阻止命令行推送暴露邮箱。客户端「关于作者」的公开联络邮箱与 Git 提交邮箱是两处独立设置。 [GitHub 邮箱设置](https://docs.github.com/en/account-and-profile/concepts/email-addresses)
3. README 和 Release 截图链接按 `shezhang520/sound-roost` 准备。若你使用其他仓库名，在三份 README 和 Release 正文里把该路径改成实际的 `账户名/仓库名`。要保持源码 ZIP 与最终标签对应，链接改动后重新生成源码 ZIP 和它的 SHA-256，再上传。

## 2. 把源码放上 GitHub

### 新仓库

1. 在 GitHub 点右上角 **＋ → New repository**，填写 `sound-roost`，准备正式公开时选 **Public**。保持仓库初始为空，源码已经自带 README、许可证和忽略规则。
2. 在刚解压出的项目根目录打开终端。用你刚复制的地址替换命令里的 `YOUR_GITHUB_NOREPLY_EMAIL`。如果你用的是其他仓库名，把远程地址同步改掉。

```powershell
git init -b main
git config user.name "shezhang520"
git config user.email "YOUR_GITHUB_NOREPLY_EMAIL"
git add --dry-run .
git add .
git status --short
git commit -m "Release Sound Roost 2.0.8"
git remote add origin https://github.com/shezhang520/sound-roost.git
git push -u origin main
```

检查 `git status` 时，应看到源码、文档和截图。把客户端 EXE、服务端压缩包、真实账号资料、运行数据和内测目录留在仓库外。首次推送若提示登录，按 GitHub 的登录窗口完成授权。 [GitHub 官方源码导入指南](https://docs.github.com/en/migrations/importing-source-code/using-the-command-line-to-import-source-code/adding-locally-hosted-code-to-github)

### 已有仓库

先克隆你的仓库，再把新源码解压出来的文件同步到克隆目录，保留原来的 `.git`。检查改动清单和旧版本遗留文件，提交到你的发布分支，合并后再发布。已有分支保留原历史。

## 3. 填写项目首页

1. 刷新 **Code** 页，确认能看到主截图，以及 **English**、**日本語** 两个入口。打开每个入口检查文字和两张主截图是否正常显示。
2. 点右侧 **About** 的齿轮，填写《GitHub 页面文案》中的 Description 和 Topics。GitHub 的 Description 只有一个栏位，选一条即可。
3. 访客从 README 的下载入口进入 **Releases**。发布成功前，该入口还没有本次正式版可下载。 [GitHub README 与相对图片路径](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/about-readmes)

## 4. 建立正式 Release

1. 在网页打开 **Releases → Draft a new release**。输入标签 `v2.0.8`，选 **Create new tag**，目标指向刚推送并核对过的分支。若标签已经存在，先确认它指向这次的源码提交。
2. 标题填 `声栖 2.0.8 · Sound Roost`。把 `GitHub-Release-2.0.8.md` 的 Markdown 粘贴到正文，可以用 **Preview** 查看语言段落和截图。
3. 在底部 **Assets** 上传 **Release-uploads** 文件夹里的全部文件。两份 Linux 压缩格式任选其一下载，发布时可同时提供。手工上传的 `Sound-Roost-2.0.8-Source.zip` 是这次发行附带的对应源码，GitHub 也会为标签生成 Source code 链接。
4. 保持 **Set as a pre-release** 未选中，选择 **Set as the latest release**（如果页面显示此选项）。可先保存草稿复查。确认后点 **Publish release**。 [GitHub 官方 Release 操作说明](https://docs.github.com/en/repositories/releasing-projects-on-github/managing-releases-in-a-repository)

## 5. 发布前后各核对一遍

| 核对 | 看什么 |
| --- | --- |
| 版本一致 | 标签是 `v2.0.8`，README、客户端和资产文件名都对应 `2.0.8`。 |
| 资料一致 | Release 里包含对应源码、GPL 许可证、第三方署名和 SHA-256。 |
| 下载无误 | 发布后用浏览器访客窗口打开 Releases，下载一个客户端并检查它能运行。 |
| 校验正确 | 在下载文件所在目录运行以下 PowerShell 命令。结果应与 `SHA256SUMS.txt` 的同名文件一致。 |

```powershell
Get-FileHash -LiteralPath './Sound-Roost-2.0.8-Windows-x64-Client.exe' -Algorithm SHA256
```

发布资产采用 ASCII 文件名，方便文件名和校验清单逐项对应。上传后仍请核对 GitHub 显示的资产名。 [GitHub Release 资产命名说明](https://docs.github.com/en/rest/releases/assets)
