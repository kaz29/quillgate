# quillgate

[![npm](https://img.shields.io/npm/v/quillgate)](https://www.npmjs.com/package/quillgate)
[![CI](https://github.com/kaz29/quillgate/actions/workflows/ci.yml/badge.svg)](https://github.com/kaz29/quillgate/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/npm/l/quillgate)](LICENSE)

*読み方は「クイルゲート」です。編集者のための羽ペン（quill）と、リポジトリの前に立つ門（gate）から名付けました。*

**GitHub アカウントを持たない編集者が、Git ベースのサイトに書き込めるようにします。**
quillgate は [Sveltia CMS](https://github.com/sveltia/sveltia-cms) を [Azure Static Web Apps](https://learn.microsoft.com/azure/static-web-apps/) 上で動かし、編集者を組織の ID プロバイダーでサインインさせます。保存のたびにプルリクエストが作られます。マージしない限り、公開ブランチには何も反映されません。

quillgate は、[Sveltia CMS](https://github.com/sveltia/sveltia-cms) を包む薄いレイヤーです。編集機能はすべて Sveltia CMS が担っています。

[English](README.md)

- **編集者に GitHub アカウントは不要です。** 編集者は Microsoft Entra ID、GitHub、または任意の OpenID Connect プロバイダーでサインインします。アクセス権は Static Web Apps のロールで、1人ずつ付与します。
- **ブラウザーに GitHub トークンを渡しません。** 同じ Static Web App 上の小さな API が GitHub App のインストールトークンで GitHub と通信し、CMS の編集ワークフローに必要な操作だけを許可します。
- **プルリクエストのみです。** API はデフォルトブランチへの直接の書き込みを拒否します。公開とは、プルリクエストをマージすることです。
- **どの静的サイトにも使えます。** Next.js、Astro、Hugo、Eleventy など。quillgate は管理画面を追加するだけで、サイトとそのデプロイはそのままです。
- **サーバーは不要です。** 管理画面と API は Static Web Apps 上で動きます (Microsoft または GitHub のサインインなら Free プランで動作します)。

```mermaid
flowchart LR
  Editor -->|sign in: Entra ID / GitHub / OIDC| Admin["Static Web App<br/>Sveltia CMS + quillgate API"]
  Admin -->|GitHub App token<br/>cms/* branches and PRs only| Repo[(Your GitHub repository)]
  Repo -->|merge| Site[Your site's own deployment]
```

## クイックスタート

サイトのリポジトリで次を実行します。

```bash
npx quillgate init
```

いくつか質問されます (可能なものは git リモートから自動で検出します)。完了すると次のファイルが追加されます。

| ファイル | 内容 |
|---|---|
| `quillgate/quillgate.json` | リポジトリ、ブランチ、サインイン方法、ロール |
| `quillgate/config.yml` | [Sveltia CMS の設定](https://sveltiacms.app/docs)。コレクション、フィールド、メディアフォルダー |
| `.github/workflows/quillgate.yml` | 管理画面をビルドし、Azure Static Web Apps にデプロイします |

続いて、リポジトリごとに一度だけ次の作業をします (詳細は [docs/ja/setup.md](docs/ja/setup.md))。

1. Contents と Pull requests の読み書き権限を持つ **GitHub App** を作成し、このリポジトリだけにインストールします。
2. 管理画面用の **Azure Static Web App** を作成します。デプロイトークンを `QUILLGATE_SWA_TOKEN` シークレットに、App の ID、インストール ID、秘密鍵をそのアプリ設定に登録します。
3. デフォルトブランチを **ruleset** で保護し (プルリクエスト必須、承認数 0)、自動マージを許可します。
4. プッシュします。編集者を `editor` ロールで招待します。

## コマンド

| コマンド | |
|---|---|
| `npx quillgate init` | 現在のリポジトリに quillgate を追加します。`--yes` や `--help` に載っているフラグを使うと質問を省略できます。 |
| `npx quillgate build` | 管理画面を `.quillgate/admin` に、API を `.quillgate/api` にビルドします。ワークフローがこれを実行します。 |
| `npx quillgate dev` | [SWA CLI](https://azure.github.io/static-web-apps-cli/) でビルドしてローカルで実行します ([Azure Functions Core Tools](https://learn.microsoft.com/azure/azure-functions/functions-run-local) が必要です)。 |

## 設定

`quillgate/quillgate.json`:

```json
{
  "repo": "acme/website",
  "branch": "main",
  "role": "editor",
  "auth": { "provider": "entra", "tenantId": "00000000-0000-0000-0000-000000000000" }
}
```

| キー | |
|---|---|
| `repo` | CMS が書き込む `owner/name`。GitHub App がこのリポジトリにインストールされている必要があります。 |
| `branch` | プルリクエストのマージ先ブランチ。通常はサイトのデプロイ元ブランチです。 |
| `role` | 編集者に必要な Static Web Apps のロール。編集者はこのロールで招待します。 |
| `auth` | サインイン方法: `entra`、`entra-common`、`github`、`oidc`。[docs/ja/auth.md](docs/ja/auth.md) を参照してください。 |

`quillgate/config.yml` は通常の Sveltia CMS の設定です。`backend` は書かないでください。quillgate が補います。`publish_mode: editorial_workflow` は残してください。

## ドキュメント

- [セットアップ](docs/ja/setup.md): GitHub App、Static Web App、ブランチ保護、編集者
- [サインインプロバイダー](docs/ja/auth.md)
- [セキュリティモデル](docs/ja/security.md): API が許可する操作と既知の制限
- [アーキテクチャ](docs/ja/architecture.md): 仕組みと設計の理由

## アップグレード

ワークフローはバージョンを固定しています (`npx quillgate@x.y.z build`)。アップグレードするには、そこのバージョンを変更します。各リリースは、テスト済みの Sveltia CMS のバージョンを固定しています。

## ライセンス

[MIT](LICENSE)
