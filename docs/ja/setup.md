# セットアップ

[English](../setup.md)

`npx quillgate init` の後に一度だけ行う設定です。GitHub リポジトリの管理者権限と Azure サブスクリプションが必要です。

## 1. GitHub App

quillgate は GitHub App として GitHub に書き込みます。そのため、編集者に GitHub アカウントは不要で、トークンがブラウザーに渡ることもありません。

1. GitHub → Settings → Developer settings → **GitHub Apps** → New GitHub App (または組織の設定から)。
   - Homepage URL: 何でも構いません。たとえばサイトの URL です。
   - Webhook: **オフ** (Active のチェックを外します)。
   - Repository permissions:

     | 権限 | アクセス |
     |---|---|
     | Contents | Read and write |
     | Pull requests | Read and write |
     | Metadata | Read-only (必須) |

     Issues は不要です。プルリクエストのラベルは Pull requests 権限で操作できます。
   - Where can this GitHub App be installed: **Only on this account**。
2. **App ID** を控えます (数字です。`Iv` で始まる Client ID ではありません)。
3. **秘密鍵** (`.pem` ファイル) を生成します。
4. App を **このリポジトリだけ** にインストールします。インストール ID は、インストールの設定画面の URL の末尾にある数字です (`…/installations/12345678`)。

1 つの App で複数のリポジトリを扱えます。ただし、各リポジトリの管理画面が書き込むのは、その `quillgate.json` に書かれたリポジトリだけです。

## 2. Azure Static Web App

管理画面用の Static Web App を作成します。サイトも Static Web Apps で動いている場合でも、サイトとは別のものにします。

1. Azure portal → Create a resource (リソースの作成) → **Static Web App**。
   - Plan: `entra-common` または `github` のサインインなら **Free**、`entra` または `oidc` なら **Standard** です ([理由](auth.md))。
   - Deployment source: **Other** (quillgate のワークフローがデプロイします)。
2. **デプロイトークン** (Overview → Manage deployment token) をコピーし、リポジトリのシークレット **`QUILLGATE_SWA_TOKEN`** に登録します (GitHub → Settings → Secrets and variables → Actions)。
3. **アプリ設定** を追加します (Settings → Environment variables)。

   | 名前 | 値 |
   |---|---|
   | `GH_APP_ID` | App ID |
   | `GH_INSTALLATION_ID` | インストール ID |
   | `GH_APP_PRIVATE_KEY` | 秘密鍵を **1 行にしたもの**。改行は `\n` と書きます |
   | サインインの設定 | [auth.md](auth.md) を参照 (`AAD_CLIENT_ID` / `AAD_CLIENT_SECRET`、または `OIDC_CLIENT_ID` / `OIDC_CLIENT_SECRET`) |

   ポータルの入力欄は 1 行です。複数行の鍵を貼り付けると鍵が壊れ、API が 500 で失敗します。macOS で 1 行の形にするには次のようにします。

   ```bash
   awk 'BEGIN{ORS="\\n"} {print}' your-app.private-key.pem | pbcopy
   ```

   任意で上書きできる設定: `GH_OWNER`、`GH_REPO`、`GH_DEFAULT_BRANCH`、`EDITOR_ROLE`。通常は `quillgate.json` の値が使われます。

## 3. ブランチ保護

quillgate の API は、デフォルトブランチへの直接の書き込みをすでに拒否します。GitHub 側でも保護してください。

1. Settings → Rules → **Rulesets** → New branch ruleset で、デフォルトブランチを対象にします。
   - Require a pull request before merging を有効にし、**required approvals は 0** にします。プルリクエストを作成してマージするのは App の bot で、bot は自分のプルリクエストを承認できません。レビューを必須にしたい場合は、代わりに App を bypass list に追加します。
   - `cms/*` は対象にしないでください。CMS はこれらのブランチにプッシュします。
2. Settings → General → **Allow auto-merge**。公開の時点で必須チェックがまだ実行中の場合、Sveltia はマージする代わりに自動マージを有効にします。

## 4. デプロイ

`quillgate/`、`.github/workflows/quillgate.yml`、`.gitignore` の変更をコミットし、デフォルトブランチにプッシュします。**quillgate** ワークフローが管理画面をビルドしてデプロイします。以後、`quillgate/` を変更すると再デプロイされます。

## 5. 編集者

`oidc` のサインインでは、代わりに `QUILLGATE_EDITORS` アプリ設定に編集者を列挙します ([auth.md](auth.md#oidc-の編集者))。それ以外の場合は、Static Web App → **Role management** → Invite で招待します。

- Authentication provider: `quillgate.json` で指定したプロバイダー (`entra` と `entra-common` なら Microsoft Entra ID、`github` なら GitHub)。
- Invitee details: プロバイダーがユーザー名として返す値 (Microsoft ならメールアドレス、GitHub ならユーザー名)。
- Role: `editor` (または `quillgate.json` の `role`)。

編集者は招待リンクを開いてサインインし、その後は管理画面の URL を使います。ロールはサインイン時に読み込まれます。すでにサインインしていた人は、いったんサインアウト (`/.auth/logout`) してから再度サインインする必要があります。

ロールがない場合、サインイン後に管理画面は 403 を返します。これは想定どおりの動作です。サインインしただけでは何の権限も与えられません。

## 動作確認

1. 管理画面の URL を開いてサインインします。Sveltia のログイン画面が表示されたら **Sign in with GitHub** を選びます (GitHub ではなく quillgate 経由でサインインします)。
2. エントリーを作成して保存します。リポジトリに `cms/<collection>/<slug>` ブランチとドラフトのプルリクエストができます。
3. エントリーを Ready にして公開します。プルリクエストがマージされ、サイト自身のワークフローがデプロイします。

## トラブルシューティング

| 症状 | 原因 |
|---|---|
| サインイン直後に 403 | ロールがありません。ユーザーを招待し、サインアウトしてから再度サインインしてもらいます。 |
| API が 502、"quillgate could not reach GitHub: fetch failed" | Azure と GitHub の間のネットワークエラーです。再試行し、続くようなら GitHub の稼働状況を確認します。 |
| API が 502、"installation token failed" | `GH_APP_ID` の誤り (Client ID ではなく App ID を使います)、`GH_INSTALLATION_ID` の誤り、または改行を含んだまま貼り付けた鍵。 |
| 保存時に "Resource not accessible by integration" | `quillgate.json` のリポジトリに App がインストールされていないか、Contents / Pull requests の書き込み権限がありません。 |
| 403 `createCommitOnBranch: cms/* only` | CMS がデフォルトブランチに直接書き込もうとしました。`publish_mode: editorial_workflow` が設定されていないか、メディアライブラリからの削除です ([security.md](security.md#既知の制限) を参照)。 |
| デプロイ失敗: "auth configuration … only supported on the Standard SKU" | `entra` と `oidc` には Standard プランが必要です。 |
| Entra のサインインが失敗する | アプリの登録で **ID tokens** を有効にします (Authentication → Implicit grant and hybrid flows)。 |
