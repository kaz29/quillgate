# アーキテクチャ

[English](../architecture.md)

quillgate の仕組みと、このように作られている理由を説明します。API が適用するルールについては [security.md](security.md) を参照してください。

## 構成要素

```mermaid
sequenceDiagram
  participant E as Editor's browser
  participant S as Static Web App (admin)
  participant A as quillgate API (managed functions)
  participant G as GitHub

  E->>S: open admin
  S-->>E: 302 to sign-in (Entra ID / GitHub / OIDC)
  E->>S: signed in, has editor role
  S-->>E: Sveltia CMS (index.html, config.yml)
  E->>A: popup /api/auth
  A-->>E: placeholder token (no GitHub credential)
  E->>A: /api/github/... (REST, GraphQL)
  A->>A: role, CSRF and policy checks
  A->>G: same request with an installation token
  G-->>A: response
  A-->>E: response
```

| 部分 | 場所 | 役割 |
|---|---|---|
| Sveltia CMS | `.quillgate/admin/` (ビルド結果) | 編集 UI のすべて。本体は quillgate のリリースでバージョンを固定し、Static Web App から配信します。一部の機能は、動作中に公開 CDN から追加のコードを読み込みます ([security.md](security.md#外部から読み込むもの))。 |
| `index.html` | `.quillgate/admin/` | `config.yml` を読み込み、Sveltia の GitHub バックエンドの接続先を同じオリジンの API に向けます (`api_root`、`graphql_api_root`、`auth_endpoint`)。 |
| `staticwebapp.config.json` | `.quillgate/admin/` | サインインプロバイダー、全ルートでのロール、401 時のリダイレクト。`quillgate.json` から生成します。 |
| API | `.quillgate/api/` | `auth` (サインインのハンドシェイク)、`github` (ポリシー付きのプロキシ)、`roles` (OIDC 用のロールの取得元)。1 つのバンドル済みファイルで、デプロイ時に `npm install` は不要です。 |
| `quillgate.runtime.json` | `.quillgate/api/` | API 用のリポジトリ、ブランチ、ロール。CMS と同じ `quillgate.json` から生成するため、両者が食い違うことはありません。 |

## 設計判断

**Decap CMS ではなく Sveltia CMS を使う。** Sveltia の GitHub バックエンドは GraphQL の `createCommitOnBranch` でコミットします。これにより GitHub が署名したコミットになり、API 呼び出しも少なく予測しやすくなります。編集ワークフローはラベル付きのプルリクエストなので、ブランチのポリシーにそのまま対応付けられます。

**OAuth や個人トークンではなく GitHub App を使う。** 編集者に GitHub アカウントは不要で、トークンは 1 つのリポジトリに限定され、有効期間が短く、ブラウザーに渡りません。代償として、コミットの作成者は App の bot になります。編集者は `Co-authored-by` として記録します。

**CMS 自身の認証ではなく Static Web Apps の認証を使う。** Sveltia はトークンを返す OAuth のポップアップを前提としています。quillgate は、Static Web Apps がユーザーをサインインさせた後、そのポップアップに自分で応答します。API は自分が発行したそのトークンを無視します。誰が編集者かは、CMS の外で Static Web Apps のロールによって決まります。

**GitHub だけでなく API でもポリシーを適用する。** ruleset は公開ブランチを守りますが、Contents の書き込み権限を持つインストールトークンでは、ほかのエンドポイントを使って任意のブランチを作成・削除したり、ほかのファイルを変更したりできてしまいます。API はトークンでできることを、編集ワークフローに必要な範囲 (`cms/*` ブランチ、デフォルトブランチへのプルリクエスト、ラベル) に絞り込みます。

**CSRF トークンではなく同一オリジンの確認を使う。** Static Web Apps は `Authorization` ヘッダーをマネージド関数に届く前に置き換えます (ローカルのエミュレーターは置き換えません)。そのため、Sveltia が送るこのヘッダーは使えません。ブラウザーは常に `Sec-Fetch-Site` を送り、ページのスクリプトはこれを設定できません。

**リポジトリの設定はファイルに、シークレットはアプリ設定に置く。** リポジトリとブランチは、ビルド時に CMS の設定と API の両方に書き込まれます。Static Web App に置くのはシークレットだけです。そのため、リポジトリ名の変更はポータルでの操作ではなく、コミットで済みます。

**管理画面には別の Static Web App を使う。** サイトは自身のホスティングをそのまま使い、認証も API も不要です。管理画面は、サイトに影響を与えずに完全にロックダウンできます。

**画像はリポジトリに置く。** Sveltia のデフォルトのメディアライブラリは画像をエントリーと一緒にコミットするため、画像はエントリーと一緒にレビューされ、公開されます。JPEG と PNG はアップロード前にブラウザーで WebP に変換されます。メディアライブラリが大きくなると、サイトのホスティングのサイズ上限を超える可能性があります。外部ストレージ (たとえば Sveltia が対応している Azure Blob Storage) の利用は、拡張として考えられます。

## 知っておくとよいこと

quillgate を作る過程で集めた事実です。上記の設計判断のいくつかは、これらが理由になっています。

- Sveltia は、デフォルト以外の `api_root` には `/api/v3` を付け足します。API はこれを取り除きます。`/graphql` で終わる `graphql_api_root` はそのまま使われます。
- インストールトークンでは、リポジトリの `permissions` がすべて `false` で返り、`GET /user` は 403 を返します。API はプッシュ権限があると応答し、`/user` にはサインイン中のユーザーの情報で応答します。
- エントリーを Ready にするとき、Sveltia はプルリクエストの承認も試みます。API はこれを拒否します。Sveltia は警告をログに出して処理を続けます。
- Sveltia は、空の任意フィールドを空文字列 (`field: ''`) として保存します。サイトジェネレーターは空の値を未設定として扱ってください。
- Sveltia の `datetime` ウィジェットは、タイムゾーンなしで値を保存します (`2026-01-01T09:00:00`)。YAML パーサーはこれを UTC として読みます。
- Static Web Apps はサインイン時にロールを読み込みます。すでにサインインしている人を招待した場合、その人はいったんサインアウトしてから再度サインインする必要があります。
- Static Web Apps のマネージド関数がサポートする Node.js は 22 までです。
