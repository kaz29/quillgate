# Sign-in providers

[日本語](ja/auth.md)

Editors sign in with Static Web Apps authentication. `auth.provider` in `quillgate.json` picks one provider; quillgate switches off the others, sends anonymous visitors to the chosen sign-in, and requires the editor role on every route.

| `provider` | Who can sign in | Plan | App settings |
|---|---|---|---|
| `entra` | Users of one Microsoft Entra ID tenant (your app registration) | Standard | `AAD_CLIENT_ID`, `AAD_CLIENT_SECRET` |
| `entra-common` | Any Microsoft account (SWA's built-in sign-in) | Free | none |
| `github` | Any GitHub account (SWA's built-in sign-in) | Free | none |
| `oidc` | Users of any OpenID Connect provider (Okta, Auth0, Google Workspace, Keycloak…) | Standard | `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET`, `QUILLGATE_EDITORS` |

With every provider, **being able to sign in grants nothing**. Only users who have the role can use the admin: you invite them (Entra ID, GitHub), or list them in `QUILLGATE_EDITORS` (OpenID Connect).

## `entra`

Recommended for organizations on Microsoft 365: sign-in is limited to your tenant before the role check.

```json
"auth": { "provider": "entra", "tenantId": "00000000-0000-0000-0000-000000000000" }
```

1. Entra ID → App registrations → New registration.
   - Supported account types: **this organizational directory only**.
   - Redirect URI (Web): `https://<admin-host>/.auth/login/aad/callback`
2. Authentication → Implicit grant and hybrid flows → enable **ID tokens**. Static Web Apps requests `code id_token`; without this, sign-in fails.
3. Certificates & secrets → new client secret.
4. App settings: `AAD_CLIENT_ID` (Application (client) ID), `AAD_CLIENT_SECRET` (the secret's value).

Entra app roles are not used. Static Web Apps only honors roles from its own invitations.

## `entra-common`

```json
"auth": { "provider": "entra-common" }
```

No registration. Anyone with a Microsoft account can sign in; only invited users get the role.

## `github`

```json
"auth": { "provider": "github" }
```

No registration. Invite editors by GitHub username. Their edits are recorded as `Co-authored-by: <username> <username@users.noreply.github.com>`. They still do not need access to the repository.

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

- `name`: lowercase letters, digits and `-`; it becomes `/.auth/login/<name>`. Built-in names (`aad`, `github`, …) are not allowed.
- `nameClaim`: the claim used as the user name (default `email`). Invite editors with that value.
- `scopes`: default `openid profile email`.
- Register the redirect URI `https://<admin-host>/.auth/login/<name>/callback` (and, for sign-out, `https://<admin-host>/.auth/logout/<name>/callback`) with your provider, and set `OIDC_CLIENT_ID` / `OIDC_CLIENT_SECRET`.

### Editors for `oidc`

Static Web Apps invitations only cover Microsoft Entra ID and GitHub. For a custom provider, quillgate assigns the role itself: the generated configuration sets `rolesSource` to the API's `/api/roles` function, which Static Web Apps calls after every sign-in.

- List editors in the app setting **`QUILLGATE_EDITORS`**, separated by commas or new lines, for example `jane@example.com, bob@example.com`. Matching is case-insensitive, against the user name and the user's email claims (`email`, `preferred_username`, `upn`).
- Changes apply at the editor's next sign-in.
- Microsoft documents role functions as a preview feature, and once `rolesSource` is set, invitations are ignored.

## Commit attribution

GitHub App commits are authored by the App's bot and signed by GitHub. The API appends the editor as a `Co-authored-by` trailer:

| Provider | Trailer |
|---|---|
| Entra ID, or any provider whose user name is an email | `name <email>` |
| GitHub | `username <username@users.noreply.github.com>` |
| Other | `name <user-id@users.noreply.invalid>` |
