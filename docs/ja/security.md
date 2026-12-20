# セキュリティモデル

[English](../security.md)

quillgate の役割は、GitHub アカウントを持たない人がコンテンツを編集できるようにしつつ、その操作をすべてレビュー可能に保つことです。このページでは、何が何を守っているか、そして何が対象外かを説明します。

## 管理画面にアクセスできるユーザー

- 管理画面の Static Web App のすべてのルート (API を含む) で、編集者ロールが必要です (`allowedRoles`)。匿名の訪問者はサインインへリダイレクトされます。
- 有効なサインインプロバイダーは 1 つだけです。それ以外は 404 を返します。
- ロールは Static Web Apps の招待から、OpenID Connect の場合は `QUILLGATE_EDITORS` から付与されます。サインインしただけでは何の権限も与えられません。
- API はリクエストのたびに、Static Web Apps が設定する `x-ms-client-principal` ヘッダーからロールを再確認します。マネージド関数には Static Web Apps 経由でしか到達できず、Static Web Apps はこのヘッダーを上書きします。

## ブラウザーに渡るもの

- GitHub の認証情報は渡りません。Sveltia が期待するサインインのポップアップはプレースホルダーのトークンを返し、API はそれを破棄します。
- API は GitHub App の秘密鍵 (アプリ設定) を保持し、それを短期間有効なインストールトークンと交換します (有効期間は 1 時間で、期限の 5 分前までキャッシュします)。

## API が GitHub へ通すもの

GitHub への経路は API だけです。API は、設定されたリポジトリを対象とし、以下のポリシーを満たすリクエストだけを転送します。それ以外はすべて 403 になります。

**REST** (`packages/quillgate/src/api/lib/policy.ts`)

| 許可 | 備考 |
|---|---|
| すべての読み取り (`GET`、`HEAD`) | トークンが読めるのはインストール先のリポジトリだけです |
| `refs/heads/cms/*` の作成、移動、削除 | 編集ワークフローのブランチのみ |
| `POST pulls` | `cms/*` からデフォルトブランチへのものだけ |
| `PATCH pulls/:n`、`PUT pulls/:n/merge` | ドラフト状態の変更と公開 |
| プルリクエストのラベル | ワークフローの状態 (`sveltia-cms/*`)。`PATCH issues/:n` は `labels` のみ |

拒否されるものの例: デフォルトブランチやその他のブランチへの書き込み、contents API、Git Data API、コミットステータス、レビュー、コラボレーター、フック、設定。

**GraphQL** (`packages/quillgate/src/api/lib/graphqlPolicy.ts`)

- クエリは許可されます。
- ミューテーションは許可リスト (`createCommitOnBranch`、`createRef`、ドラフト / ready-for-review、自動マージの有効化と無効化) に含まれている必要があります。また、入力を変数として渡す必要があり、その変数が検査されます。コミットは設定されたリポジトリの `cms/*` に対してのみ、ref は `refs/heads/cms/` 以下のみです。それ以外は、`mergePullRequest` も含めて拒否されます。

**CSRF** (`packages/quillgate/src/api/lib/csrf.ts`): 書き込みには `Sec-Fetch-Site: same-origin` が必要です (このヘッダーを送らないブラウザーでは、一致する `Origin` が必要です)。Static Web Apps はマネージド関数へ転送する途中で `Authorization` ヘッダーを置き換えるため、このヘッダーは CSRF トークンとして使えません。

## 公開ブランチを守るもの

1. API は公開ブランチに書き込みません。コンテンツが入るのは、`cms/*` のプルリクエストをマージしたときだけです。
2. ruleset が公開ブランチでプルリクエストを必須にしているため、App も他の誰も直接プッシュできません。
3. すべての変更は App の bot によるコミットで、GitHub が署名し、編集者が `Co-authored-by` トレーラーに記録され、プルリクエストとして確認できます。

編集者はマージできます。CMS における「公開」とはマージのことです。公開前に人によるレビューを必須にしたい場合は、ruleset の required approvals を 0 より大きくし、App を bypass list に追加しないでください。この場合、編集者はプルリクエストを準備でき、GitHub にアクセスできる人が承認してマージします。

## 外部から読み込むもの

Sveltia CMS の本体は Static Web App から配信されますが、Sveltia は動作中に一部のコードやアセットを公開 CDN から読み込みます。読み込むのは編集者のブラウザーで、quillgate の API は経由しません。GitHub のトークンにも触れません。

| ホスト | 内容 | タイミング |
|---|---|---|
| `unpkg.com` | Sveltia が必要に応じて読み込むライブラリ: `svgo` (アップロードした SVG の最適化)、`pdfjs-dist` (PDF のプレビュー)、`leaflet` と `terra-draw` (地図フィールド)、`exifr` (画像のメタデータ)、`turndown` (HTML を Markdown として貼り付け)、`immutable`、`@sindresorhus/transliterate` | その機能を使ったとき |
| `unpkg.com` | Shiki の言語定義とテーマ、Sveltia の翻訳ファイルと UI のアセット、`@sveltia/cms` の最新バージョン (更新のお知らせ用) | コードの色付け、英語以外の UI、起動時 |
| `cdn.jsdelivr.net` | フォント (Fontsource) | 起動時 |

これにより、次のことが言えます。

- 編集者のネットワークから、これらのホストに接続できる必要があります。管理画面に Content Security Policy を設定する場合も、これらを許可する必要があります (quillgate は設定していません)。
- これらのライブラリのバージョンは Sveltia CMS が決めます。quillgate では固定していません。
- このリストにあるパッケージのセキュリティアラート (例: `svgo` が依存する `css-what`) は、CDN から編集者のブラウザーに読み込まれ、編集者が選んだファイルを処理するコードについてのものです。quillgate と一緒に npm でインストールされるコピーは実行されません。

## 既知の制限

- **メディアライブラリからの削除は失敗します。** 403 `createCommitOnBranch: cms/* only` になります。エントリーの外では、Sveltia はデフォルトブランチに直接コミットしますが、quillgate は設計上これを拒否します。ファイルの削除はプルリクエストで行ってください。Assets ページで直接アップロードする場合も同じように失敗すると考えられます (未確認)。エントリーの中で追加した画像は、そのエントリーのプルリクエストに含まれるため動作します。
- **プルリクエストのプレビューは公開されます。** サイトのホスティングがプルリクエストのプレビューをビルドする場合 (Static Web Apps はビルドします)、未公開のエントリーは、プレビュー URL を知っている人なら誰でも見られます。
- **編集者は公開できます。** 上記を参照してください。
- **ログ。** API は編集者と操作内容 (コンテンツ自体は含みません) を Static Web App の Functions のログに記録します。

## 脆弱性の報告

[SECURITY.md](../../SECURITY.md) を参照してください。
