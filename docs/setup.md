# Setup

[日本語](ja/setup.md)

This is the one-time setup after `npx quillgate init`. You need admin access to the GitHub repository and an Azure subscription.

## 1. GitHub App

quillgate writes to GitHub as a GitHub App, so editors need no GitHub account and no token reaches the browser.

1. GitHub → Settings → Developer settings → **GitHub Apps** → New GitHub App (or under your organization's settings).
   - Homepage URL: anything, for example your site.
   - Webhook: **off** (uncheck Active).
   - Repository permissions:

     | Permission | Access |
     |---|---|
     | Contents | Read and write |
     | Pull requests | Read and write |
     | Metadata | Read-only (required) |

     Issues are not needed: pull request labels work with the Pull requests permission.
   - Where can this GitHub App be installed: **Only on this account**.
2. Note the **App ID** (a number; not the Client ID that starts with `Iv`).
3. Generate a **private key** (a `.pem` file).
4. Install the App on **this repository only**. The installation ID is the number at the end of the installation's settings URL (`…/installations/12345678`).

One App can serve several repositories, but each repository's admin only ever writes to the repository in its `quillgate.json`.

## 2. Azure Static Web App

Create a Static Web App for the admin. It is separate from your site, even if your site also runs on Static Web Apps.

1. Azure portal → Create a resource → **Static Web App**.
   - Plan: **Free** for `entra-common` or `github` sign-in, **Standard** for `entra` or `oidc` ([why](auth.md)).
   - Deployment source: **Other** (the quillgate workflow deploys it).
2. Copy the **deployment token** (Overview → Manage deployment token) into the repository secret **`QUILLGATE_SWA_TOKEN`** (GitHub → Settings → Secrets and variables → Actions).
3. Add the **app settings** (Settings → Environment variables):

   | Name | Value |
   |---|---|
   | `GH_APP_ID` | App ID |
   | `GH_INSTALLATION_ID` | Installation ID |
   | `GH_APP_PRIVATE_KEY` | The private key **on one line**, with newlines written as `\n` |
   | sign-in settings | See [auth.md](auth.md) (`AAD_CLIENT_ID` / `AAD_CLIENT_SECRET`, or `OIDC_CLIENT_ID` / `OIDC_CLIENT_SECRET`) |

   The portal's input is single-line. Pasting a multi-line key breaks it and the API fails with 500. To get the one-line form on macOS:

   ```bash
   awk 'BEGIN{ORS="\\n"} {print}' your-app.private-key.pem | pbcopy
   ```

   Optional overrides: `GH_OWNER`, `GH_REPO`, `GH_DEFAULT_BRANCH`, `EDITOR_ROLE`. Normally they come from `quillgate.json`.

## 3. Branch protection

The quillgate API already refuses direct writes to your default branch. Protect it on GitHub as well:

1. Settings → Rules → **Rulesets** → New branch ruleset, targeting the default branch.
   - Require a pull request before merging, **required approvals: 0**. The App's bot opens and merges the pull requests, and cannot approve its own. To require reviews, add the App to the bypass list instead.
   - Do not target `cms/*`; the CMS pushes to those branches.
2. Settings → General → **Allow auto-merge**. When required checks are still running at publish time, Sveltia enables auto-merge instead of merging.

## 4. Deploy

Commit `quillgate/`, `.github/workflows/quillgate.yml` and the `.gitignore` change, and push to your default branch. The **quillgate** workflow builds and deploys the admin. Later changes to `quillgate/` redeploy it.

## 5. Editors

With `oidc` sign-in, list editors in the `QUILLGATE_EDITORS` app setting instead ([auth.md](auth.md#editors-for-oidc)). Otherwise, Static Web App → **Role management** → Invite:

- Authentication provider: the one in `quillgate.json` (Microsoft Entra ID for `entra` and `entra-common`, GitHub for `github`).
- Invitee details: what the provider reports as the user name (an email address for Microsoft, a username for GitHub).
- Role: `editor` (or the `role` in `quillgate.json`).

The editor opens the invitation link, signs in, and then uses the admin's URL. Roles are read at sign-in: someone who was already signed in must sign out (`/.auth/logout`) and back in.

Without the role, the admin returns 403 after sign-in. That is expected: sign-in alone grants nothing.

## Checking it works

1. Open the admin URL and sign in. Sveltia shows its login screen; choose **Sign in with GitHub** (it signs in through quillgate, not GitHub).
2. Create an entry and save. A `cms/<collection>/<slug>` branch and a draft pull request appear in the repository.
3. Set the entry to Ready and publish. The pull request is merged and your site's own workflow deploys it.

## Troubleshooting

| Symptom | Cause |
|---|---|
| API 502, "quillgate could not reach GitHub: fetch failed" | A network error between Azure and GitHub. Retry; if it persists, check GitHub's status. |
| 403 right after sign-in | No role. Invite the user, then sign out and in again. |
| API 502, "installation token failed" | Wrong `GH_APP_ID` (use the App ID, not the Client ID), `GH_INSTALLATION_ID`, or a key pasted with line breaks. |
| "Resource not accessible by integration" when saving | The App is not installed on the repository in `quillgate.json`, or lacks Contents / Pull requests write. |
| 403 `createCommitOnBranch: cms/* only` | The CMS tried to write to the default branch directly: `publish_mode: editorial_workflow` is missing, or it was a media library deletion (see [security.md](security.md#known-limitations)). |
| Deploy fails: "auth configuration … only supported on the Standard SKU" | `entra` and `oidc` need the Standard plan. |
| Entra sign-in fails | Enable **ID tokens** in the app registration (Authentication → Implicit grant and hybrid flows). |
