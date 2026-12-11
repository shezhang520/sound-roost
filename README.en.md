<div align="center">
  <img src="public/favicon.svg" width="72" height="72" alt="Sound Roost">
  <h1>Sound Roost</h1>
  <p><strong>Host a voice room for friends. Talk, share your screen, and watch together.</strong></p>
  <p><a href="https://github.com/shezhang520/sound-roost/releases/latest">Download 2.0.8</a> · <a href="README.md">简体中文</a> · <a href="README.ja.md">日本語</a></p>
</div>

![A shared weekend plan in Sound Roost, with room members beside the video](docs/screenshots/screen-share.png)

## What you can do in a room

| | |
| --- | --- |
| 🎙️ **Talk with friends** | Open a voice room. If someone speaks quietly, enable Night Mode on their profile and turn that person's voice up to 1000% on your side. |
| 🖥️ **Show everyone a window** | Pick a window or display and see the room members alongside it. Shared application audio and your microphone have separate controls. |
| ▶️ **Watch or listen together** | Sync playback of a shareable local video, direct HTTPS media link, or video declared on a public web page. Viewers load eligible Bilibili videos through its official embed player. You can also share audio from a chosen app or browser tab. |
| 💬 **Keep the conversation in the channel** | Send messages, images, or files. Get channel notices, friend messages, and invitations in one inbox. Channels can keep chat for 15 days, 30 days, or indefinitely. |
| 🧩 **Make it your own** | Crop your avatar, put a countdown or HTTPS data widget in the title bar, or write a channel bot using the plugin API. |

![Three demo members in the voice lobby, with the channel chat on the right](docs/screenshots/voice-room.png)

<details>
<summary>See the avatar crop editor</summary>

![The square crop can be moved and resized before saving](docs/screenshots/avatar-crop.png)

</details>

## Start with one room

1. Download the Windows x64 client from [Releases](https://github.com/shezhang520/sound-roost/releases/latest). It requires Microsoft Edge WebView2 Runtime. Open it and create a local account.
2. Create a LAN channel and send a short code or invite link. For friends on other networks, configure TCP and UDP port forwarding or use your own P2P entry.
3. To keep channels available, run the Windows or Linux server. Windows offers a graphical edition and a command-line edition with browser-based administration. The main service can share a TCP mapping with one channel. [Setup and build guide (Chinese)](docs/构建与测试.md)

## Source and contact

Created by **园丁社长** (shezhang520) with assistance from ChatGPT. Project code is licensed under [GPL-3.0-only](LICENSE). Third-party components retain their [licenses and attribution](THIRD_PARTY_NOTICES.md). Each release includes matching source code and SHA-256 checksums.

Use [Issues](https://github.com/shezhang520/sound-roost/issues) for feedback and bug reports. For private security reports, see the [security policy](SECURITY.md). [Bot developer reference](desktop/ROBOT-STANDARD.en.md)
