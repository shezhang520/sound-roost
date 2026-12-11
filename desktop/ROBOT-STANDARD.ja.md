# 同頻1.0 プラグインAPI

詳細な仕様は [ROBOT-STANDARD.md](ROBOT-STANDARD.md) が正本です。同頻本体はAPI・隔離・音声転送を提供し、サービス固有の処理、HTML/CSS/JS画面、設定説明はプラグインが実装します。音楽センターは任意の独立拡張で、本体に内蔵しません。

形式は tongpin-plugin-v2 / tongpin-worker-v1。ルートに manifest.json を置いたフォルダーを配布してください。ZIP で配布する場合は解凍後にフォルダーを選択またはドラッグします。Windows デスクトップでドラッグした場合は権限承認後にフォルダーが移動され、フォルダー選択やブラウザーからの操作ではコピーされます。上限は32リソース、1ファイル256 KiB、合計1 MiB、内部データ2 MiB。js/json/md/txt/html/css に対応し、絶対パス、パスの遡り、シンボリックリンク、実行ファイル、任意のローカル実行は禁止です。

messageMode=commands、commands、commandAccessを明示します。panelにentry/title/actionsを宣言し、各actionのaccessをview/request/control/configureから指定します。ページはtongpinPanel.invoke(action,payload)を呼び、WorkerのpanelActionハンドラーがJSONを返します。eventにはcontextId/action/payload/actor/roomが入り、実際の会話IDと権限はホストが検証します。payloadの役割を信用してはいけません。要求16KB、応答512KB、1人1プラグイン100回/分・同時2件、処理24秒以内。

Worker API：context、on、chat.send、assets.read、net.request、storage.get/set、settings.get/publish/save、audio.enqueue/queue/skip/stop。通信は承認済みHTTPSドメインのみで、本機・LAN・直接fetch・WebSocketは禁止。応答は圧縮前後8MB、要求body16KB、同時3件。専用ストレージ128KB。settings.save(values,contextId)はconfigureイベントとprivatePanelのフィールド定義が必要です。設定はDPAPIで保存されますが、許可されたプラグイン自身は与えられた秘密情報を読めるため、信頼できるプラグインにのみ提供してください。

UIはパッケージ内のHTML/CSS/通常JSで構成します。CDN、動的import、インラインイベント、style属性は利用せず、script src/link hrefを使います。ホストがnonceと厳格なCSPを付与します。ページは別のネイティブWebViewプロファイルとopaque sandbox iframeで動作し、直接通信、親DOM、機器、ダウンロード、ポップアップは使えません。プロセスツリーのCPU・メモリ制限と心拍監視は、無条件の安全認証ではありません。

本機転換処理などが必要な場合のみ、permissions.connectorとservices IDを宣言し、手動起動した独立サービスをTPX1コードでペアリングします。サービスは127.0.0.1だけで待ち受け、厳密なHost・Origin・256bit認証が必要です。普通の本機ソフトウェアであり、プラグインと同じサンドボックスではありません。同頻は任意のEXEを起動しません。APIはservices.bind/command/status、connector.request(operation,payload,contextId)。サービスもactor/accessを個別に検証してください。音楽3.0が実装例です。

通知オフでもchat.sendは{ok:true,muted:true}を返してコマンドを継続します。音声・本機拡張の無効化は再生終了とリスト消去を行います。ライブラリー削除はコード・パッケージ・専用データ・配対情報を削除しますが、独立サービス自身の音楽アカウントは消しません。画面音声から同頻とボット音声を除外する設計は必須です。

AIへの前提：この実APIと制限を使い、直接インポートできるフォルダーを生成すること。UIと業務をプラグイン側に置き、必要権限、操作区分、設定・失敗・停止・削除手順、ライセンス、テストを含めること。架空API、偽の再生・ログイン成功、EXE、セキュリティ無効化、プラットフォーム制限回避、チャットへの秘密情報送信は不可。その後に具体的な要求を追記してください。動作例はextensions/assistant-exampleとextensions/music-center-pluginです。

## 開発者モードと添付（1.0）

対象チャンネルのボットまたはライブラリー詳細から開発者診断を有効にできます。パス・構文（Nodeでは実行しない）・Worker心拍・ペアリングを自動確認し、例外、権限拒否、console出力、debug.logを非公開ログへ記録します。通常はオフです。設定内の既知の秘密情報とURLクエリーをマスクしますが、意図的に鍵をログ出力しないでください。1インスタンス100行、全体64組。サーバーではボット管理と非公開設定の両方の権限が必要です。検査は外部APIの動作保証ではなく、制限を解除しません。

permissions.files=trueを宣言してfiles.send({name,url}) / files.sendImage({name,url})を使います。chat.sendFile/sendImageも同じAPIです。小さい生成データはdataのbase64（最大32768文字、約24KB）を指定できます。URLは承認済みドメインのHTTPSのみで、ローカルファイルや任意プロキシは不可。1件8MB、全体同時2件、プラグインごとに1時間20試行・64MB、失敗も計上して再起動後も保持します。画像はPNG/JPEG/GIF/WebPの内容を検査します。通常のチャンネル添付としてボット名と7日保管ルールが適用され、権限取消・停止時は転送を中止します。一般ユーザーの添付制限は別です。



## 1.8.5 の非公開コンソール署名

panel または privatePanel を持つプラグインには Ed25519 の発行者署名と service-package.json が必要です。Worker コンソールは sign-plugin-panel.mjs で署名できます。管理者が指紋を検証して extension-trust.json に公開鍵を登録します。ローカルサービスを含む場合は service-runtime.zip も検証し、OS アカウントの権限で実行されます。Linux の管理画面で完全なサービスコンソールを表示できるのは配布版が登録した発行者のみです。他の開発者は署名済みの隔離 Worker コンソールと公開接続プロトコルを利用できます。音楽センターは独立したプラグインです。詳細は中国語版を参照してください。
