<div align="center">
  <img src="public/favicon.svg" width="72" height="72" alt="Sound Roost">
  <h1>声栖 · Sound Roost</h1>
  <p><strong>自分たちのボイスルームで、通話も、画面共有も、動画の同時視聴も。</strong></p>
  <p><a href="https://github.com/shezhang520/sound-roost/releases/latest">正式版 2.0.8 をダウンロード</a> · <a href="README.md">简体中文</a> · <a href="README.en.md">English</a></p>
</div>

![週末の予定を画面共有中。映像の右側にルームの参加者が並ぶ](docs/screenshots/screen-share.png)

## ひとつのチャンネルでできること

| | |
| --- | --- |
| 🎙️ **友だちと話す** | ボイスルームを作成できます。声が小さい相手は、プロフィールでナイトモードをオンにすると、自分側でその人の話し声だけを最大1000%まで調整できます。 |
| 🖥️ **見ている画面を共有する** | アプリのウィンドウや画面全体を選べます。共有画面の横には参加者を表示でき、アプリの音とマイクは個別に切り替えられます。 |
| ▶️ **同じ動画や音を楽しむ** | 共有する権利のあるローカル動画、HTTPS のメディア直リンク、公開ページが直接掲載する動画を同時に視聴できます。埋め込み可能な Bilibili の動画は、各参加者が公式プレーヤーで読み込みます。 |
| 💬 **会話をチャンネルに残す** | チャットで画像やファイルを送れます。チャンネル通知、フレンドからのメッセージ、招待は受信箱で確認できます。履歴の保存期間は15日、30日、または無期限です。 |
| 🧩 **自分好みに設定する** | アバターの切り抜き、タイトルバーのカウントダウンや HTTPS データ表示、チャンネル用ボットの開発に対応しています。 |

![デモ用の参加者3人がいるボイスルーム。右側はチャンネルのチャット](docs/screenshots/voice-room.png)

<details>
<summary>アバターの切り抜き画面を見る</summary>

![正方形の切り抜き範囲を移動し、大きさを調整してから保存できる](docs/screenshots/avatar-crop.png)

</details>

## まずはルームをひとつ

1. [Releases](https://github.com/shezhang520/sound-roost/releases/latest) から Windows x64 クライアントを入手し、このPCで使うローカルアカウントを作成します。Microsoft Edge WebView2 Runtime が必要です。
2. 同じネットワーク内なら、LAN チャンネルを作って短い招待コードかリンクを送ります。別のネットワークから参加する場合は、TCP・UDP のポート転送か、自分で用意した P2P 接続先を設定します。
3. チャンネルを常設するなら、Windows または Linux でサーバーを運用できます。Windows のコマンドライン版はブラウザーから管理できます。メインサービスとひとつのチャンネルで TCP の転送設定を共用できます。 [設定・ビルドガイド（中国語）](docs/构建与测试.md)

## ソースコードと連絡先

**园丁社长**（shezhang520）が制作し、ChatGPT が開発を補助しています。プロジェクトのコードは [GPL-3.0-only](LICENSE) です。サードパーティーの構成要素には [それぞれのライセンスとクレジット](THIRD_PARTY_NOTICES.md) が適用されます。各リリースには対応するソースコードと SHA-256 チェックサムを同梱します。

ご意見や不具合報告は [Issues](https://github.com/shezhang520/sound-roost/issues) へ。セキュリティ上の問題は [セキュリティポリシー](SECURITY.md) に従って非公開で連絡してください。 [ボット開発者向けガイド](desktop/ROBOT-STANDARD.ja.md)
