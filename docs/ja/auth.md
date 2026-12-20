# サインインプロバイダー

[English](../auth.md)

編集者は Static Web Apps の認証でサインインします。`quillgate.json` の `auth.provider` でプロバイダーを 1 つ選びます。quillgate はそれ以外のプロバイダーを無効にし、匿名の訪問者を選んだサインインへ送り、すべてのルートで編集者ロールを必須にします。

| `provider` | サインインできるユーザー | プラン | アプリ設定 |
|---|---|---|---|
| `entra` | 1 つの Microsoft Entra ID テナントのユーザー (自分で作成したアプリの登録) | Standard | `AAD_CLIENT_ID`, `AAD_CLIENT_SECRET` |
| `entra-common` | 任意の Microsoft アカウント (SWA 組み込みのサインイン) | Free | なし |
| `github` | 任意の GitHub アカウント (SWA 組み込みのサインイン) | Free | なし |
| `oidc` | 任意の OpenID Connect プロバイダーのユーザー (Okta、Auth0、Google Workspace、Keycloak など) | Standard | `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET`, `QUILLGATE_EDITORS` |

どのプロバイダーでも、**サインインできるだけでは何の権限も与えられません**。管理画面を使えるのはロールを持つユーザーだけです。ロールは招待で付与するか (Entra ID、GitHub)、`QUILLGATE_EDITORS` に列挙して付与します (OpenID Connect)。

## `entra`

Microsoft 365 を使っている組織に推奨します。ロールの確認より前に、サインインできるユーザーが自組織のテナントに限られます。

```json
"auth": { "provider": "entra", "tenantId": "00000000-0000-0000-0000-000000000000" }
```

1. Entra ID → App registrations (アプリの登録) → New registration。
   - Supported account types: **this organizational directory only**。
   - Redirect URI (Web): `https://<admin-host>/.auth/login/aad/callback`
2. Authentication → Implicit grant and hybrid flows → **ID tokens** を有効にします。Static Web Apps は `code id_token` を要求します。これを有効にしないとサインインに失敗します。
3. Certificates & secrets (証明書とシークレット) → 新しいクライアントシークレットを作成します。
4. アプリ設定: `AAD_CLIENT_ID` (Application (client) ID)、`AAD_CLIENT_SECRET` (シークレットの値)。

Entra のアプリロールは使いません。Static Web Apps が認めるのは、自身の招待によるロールだけです。

## `entra-common`

```json
"auth": { "provider": "entra-common" }
```

アプリの登録は不要です。Microsoft アカウントを持つ人なら誰でもサインインできますが、ロールが付くのは招待したユーザーだけです。

## `github`

```json
"auth": { "provider": "github" }
```

アプリの登録は不要です。編集者は GitHub のユーザー名で招待します。編集内容は `Co-authored-by: <username> <username@users.noreply.github.com>` として記録されます。それでも、編集者にリポジトリへのアクセス権は必要ありません。

## `oidc`

```json
"auth": {
  "provider": "oidc",
  "name": "okta",
  "wellKnown": "https://example.okta.com/.well-known/openid-configuration",
  "nameClaim": "email",
  "scopes": ["openid", "profile", "email"]
}
```

- `name`: 英小文字、数字、`-` が使えます。`/.auth/login/<name>` になります。組み込みの名前 (`aad`、`github` など) は使えません。
- `nameClaim`: ユーザー名として使うクレーム (デフォルトは `email`)。編集者はこの値で招待します。
- `scopes`: デフォルトは `openid profile email`。
- プロバイダーにリダイレクト URI `https://<admin-host>/.auth/login/<name>/callback` を登録し (サインアウト用には `https://<admin-host>/.auth/logout/<name>/callback` も)、`OIDC_CLIENT_ID` / `OIDC_CLIENT_SECRET` を設定します。

### `oidc` の編集者

Static Web Apps の招待が使えるのは Microsoft Entra ID と GitHub だけです。カスタムプロバイダーでは、quillgate 自身がロールを割り当てます。生成される設定は `rolesSource` に API の `/api/roles` 関数を指定し、Static Web Apps はサインインのたびにこの関数を呼び出します。

- 編集者はアプリ設定 **`QUILLGATE_EDITORS`** に、カンマまたは改行で区切って列挙します。例: `jane@example.com, bob@example.com`。照合は大文字と小文字を区別せず、ユーザー名とユーザーのメール関連のクレーム (`email`、`preferred_username`、`upn`) に対して行います。
- 変更は、その編集者の次回のサインインから反映されます。
- Microsoft はロール関数をプレビュー機能としています。また、`rolesSource` を設定すると招待は無視されます。

## コミットの作成者

GitHub App のコミットは、App の bot が作成者となり、GitHub が署名します。API は編集者を `Co-authored-by` トレーラーとして追記します。

| プロバイダー | トレーラー |
|---|---|
| Entra ID、またはユーザー名がメールアドレスのプロバイダー | `name <email>` |
| GitHub | `username <username@users.noreply.github.com>` |
| その他 | `name <user-id@users.noreply.invalid>` |
