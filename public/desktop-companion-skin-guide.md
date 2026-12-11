# 声栖桌宠皮肤制作指南

在「全局设置 → 声栖桌宠模式 → 外观」拖入或选择皮肤文件夹。ZIP 请先解压。导入后立即启用，桌宠库会显示预览。点击皮肤卡片可换肤，点下载图标可导出 ZIP。

## 文件与尺寸

以下文件放在同一个文件夹里。新的 v4 格式由声栖 2.0.3 起支持。

| 文件 | 尺寸 | 帧布局 | 文件上限 |
| --- | --- | --- | --- |
| `skin.json` | 文本 | 填写格式与名称 | 4 KiB |
| `sprite.png` | 1024 × 1024 | 4 列 × 4 行，每帧 256 × 256 | 1 MiB |
| `idle-extra.png` | 512 × 512 | 4 列 × 4 行，每帧 128 × 128 | 384 KiB |
| 下表 15 个天气文件 | 每个 512 × 128 | 4 列 × 1 行，每帧 128 × 128 | 每个 96 KiB |

`skin.json` 示例

```json
{
  "format": "tongpin-desktop-pet-v4",
  "name": "我的像素桌宠"
}
```

每行四帧从左到右播放。每格都需要有角色和透明背景。用相同中心和脚底位置对齐，给角色动作留足透明边。缩到约 70 像素时，角色和天气仍应容易分辨。请使用自己有权分享的图案。

| 行 | `sprite.png` | `idle-extra.png` |
| --- | --- | --- |
| 第 1 行 | 待机呼吸与眨眼，第一帧用作库预览 | 打瞌睡，眼皮下沉与低头 |
| 第 2 行 | 悬停和听歌 | 入睡、呼吸和打鼾 |
| 第 3 行 | 睡着与轻呼吸 | 梦中流口水，水珠变大后落下 |
| 第 4 行 | 点击、说话、拖动或告别 | 睁眼、揉眼或伸懒腰 |

## 独立天气动画

每种天气都由作者把角色动作和天气元素画在自己的四帧里。声栖按当前地点的天气选择一个文件播放。表里的动作是创作参考，可以换成适合角色的动作。

| 文件 | 天气 | 动作参考 |
| --- | --- | --- |
| `weather-sun.png` | 晴 | 太阳升起，角色开心地动一动 |
| `weather-moon.png` | 晴夜 | 月亮出现，角色打盹 |
| `weather-partly.png` | 晴间多云 | 云掠过太阳，角色抬眼 |
| `weather-partly-night.png` | 夜间晴间多云 | 云掠过月亮，角色看向夜空 |
| `weather-cloud.png` | 多云 | 云从头顶掠过，角色眨眼 |
| `weather-fog.png` | 雾 | 雾带掠过，角色探头 |
| `weather-rime.png` | 结霜雾 | 霜花出现，角色缩一缩 |
| `weather-drizzle.png` | 毛毛雨 | 细雨落下，角色抬头或伸手 |
| `weather-rain.png` | 雨 | 角色撑伞，雨滴落下 |
| `weather-freezing-rain.png` | 冻雨 | 雨滴落下，角色旁出现冰晶 |
| `weather-sleet.png` | 雨夹雪 | 角色撑伞，雨丝和雪花同时落下 |
| `weather-snow.png` | 雪 | 雪花飘落，角色缩一缩或围上围巾 |
| `weather-storm.png` | 雷雨 | 角色握住伞或捂耳，远处出现闪电 |
| `weather-hail.png` | 雷雨伴冰雹 | 角色护头，冰粒落下和弹起 |
| `weather-wind.png` | 大风 | 角色顶风撑住，围巾或树叶被吹动 |

待机时循环站立、当地天气、入睡和醒来。没取得当地天气时，桌宠循环站立和睡觉。遇到雨雪等天气同时伴有阵风时，优先使用天气面板显示的主天气。拖动、讲话和听歌优先播放对应动作。

导入会检查各文件的尺寸和透明背景，并把素材复制到声栖皮肤库。已有旧皮肤能继续使用。要在新版中导入或分享新版天气动作，请制作齐全的 v4 皮肤包。

## 给 AI 的提示词

```text
为 Windows 声栖制作一套可以导入的原创像素桌宠 v4 皮肤。
角色是［角色描述］，配色是［颜色］。保持每帧的像素风格、中心和脚底一致。
文件夹根目录包含 skin.json、sprite.png、idle-extra.png 和以下 15 个 PNG。
skin.json 的 format 写 tongpin-desktop-pet-v4，name 写［皮肤名］。
sprite.png 是 1024×1024 透明 PNG，4 列×4 行，不超过 1 MiB。
四行分别为待机眨眼、悬停听歌、睡觉、点击说话与挥手。
idle-extra.png 是 512×512 透明 PNG，4 列×4 行，不超过 384 KiB。
四行分别为打瞌睡、打鼾、口水落下、醒来伸懒腰。
每个天气 PNG 是 512×128 透明 PNG，四帧横排，每帧 128×128，不超过 96 KiB。
15 个文件名分别是 weather-sun.png、weather-moon.png、weather-partly.png、
weather-partly-night.png、weather-cloud.png、weather-fog.png、weather-rime.png、
weather-drizzle.png、weather-rain.png、weather-freezing-rain.png、weather-sleet.png、
weather-snow.png、weather-storm.png、weather-hail.png、weather-wind.png。
每种天气分别画四帧，角色的动作和天气元素都要画在帧里。不要复用同一组帧。
逐格检查，每帧都需要有角色和透明背景，图案留在自己的格子内。
让角色在约 70 像素时仍能认出。请勿添加背景、网格、水印或脚本。
我额外希望［你的动作需求］。
```
