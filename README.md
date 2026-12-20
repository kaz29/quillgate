# quillgate

[![npm](https://img.shields.io/npm/v/quillgate)](https://www.npmjs.com/package/quillgate)
[![CI](https://github.com/kaz29/quillgate/actions/workflows/ci.yml/badge.svg)](https://github.com/kaz29/quillgate/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/npm/l/quillgate)](LICENSE)

*Pronounced "quill-gate" (/ˈkwɪl.ɡeɪt/): a quill pen for editors, a gate in front of your repository.*

**Let editors without GitHub accounts write to your Git-based site.**
quillgate puts [Sveltia CMS](https://github.com/sveltia/sveltia-cms) on [Azure Static Web Apps](https://learn.microsoft.com/azure/static-web-apps/) and signs editors in with your organization's identity provider. Every save becomes a pull request; nothing reaches your published branch without a merge.

quillgate is a thin layer around [Sveltia CMS](https://github.com/sveltia/sveltia-cms) which does all the editing.

[日本語](README.ja.md)

- **No GitHub accounts for editors.** They sign in with Microsoft Entra ID, GitHub, or any OpenID Connect provider. Access is a Static Web Apps role you grant per person.
- **No GitHub token in the browser.** A small API on the same Static Web App talks to GitHub with a GitHub App installation token, and only allows what the CMS editorial workflow needs.
- **Pull requests only.** The API refuses direct writes to your default branch. Publishing is merging the pull request.
- **Any static site.** Next.js, Astro, Hugo, Eleventy… quillgate only adds the admin; your site and its deployment stay as they are.
- **No servers.** The admin and API run on Static Web Apps (Free plan works with Microsoft or GitHub sign-in).

```mermaid
flowchart LR
  Editor -->|sign in: Entra ID / GitHub / OIDC| Admin["Static Web App<br/>Sveltia CMS + quillgate API"]
  Admin -->|GitHub App token<br/>cms/* branches and PRs only| Repo[(Your GitHub repository)]
  Repo -->|merge| Site[Your site's own deployment]
```

## Quick start

In your site's repository:

```bash
npx quillgate init
```

It asks a few questions (detected from your git remote where it can) and adds:

| File | What it is |
|---|---|
| `quillgate/quillgate.json` | Repository, branch, sign-in and role |
| `quillgate/config.yml` | Your [Sveltia CMS configuration](https://sveltiacms.app/docs): collections, fields, media folder |
| `.github/workflows/quillgate.yml` | Builds the admin and deploys it to Azure Static Web Apps |

Then, once per repository (details in [docs/setup.md](docs/setup.md)):

1. Create a **GitHub App** with Contents and Pull requests read & write, and install it on this repository only.
2. Create an **Azure Static Web App** for the admin. Put its deployment token in the `QUILLGATE_SWA_TOKEN` secret and the App's ID, installation ID and private key in its app settings.
3. Protect your default branch with a **ruleset** (pull request required, 0 approvals) and allow auto-merge.
4. Push. Invite editors with the `editor` role.

## Commands

| Command | |
|---|---|
| `npx quillgate init` | Add quillgate to the current repository. `--yes` and the flags in `--help` skip the questions. |
| `npx quillgate build` | Build the admin into `.quillgate/admin` and the API into `.quillgate/api`. The workflow runs this. |
| `npx quillgate dev` | Build and run locally with the [SWA CLI](https://azure.github.io/static-web-apps-cli/) (needs [Azure Functions Core Tools](https://learn.microsoft.com/azure/azure-functions/functions-run-local)). |

## Configuration

`quillgate/quillgate.json`:

```json
{
  "repo": "acme/website",
  "branch": "main",
  "role": "editor",
  "auth": { "provider": "entra", "tenantId": "00000000-0000-0000-0000-000000000000" }
}
```

| Key | |
|---|---|
| `repo` | `owner/name` the CMS writes to. The GitHub App must be installed on it. |
| `branch` | Branch pull requests target, usually the one your site deploys from. |
| `role` | Static Web Apps role editors need. Invite editors with it. |
| `auth` | Sign-in: `entra`, `entra-common`, `github` or `oidc`. See [docs/auth.md](docs/auth.md). |

`quillgate/config.yml` is a regular Sveltia CMS configuration. Leave out `backend`; quillgate fills it in. Keep `publish_mode: editorial_workflow`.

## Documentation

- [Setup](docs/setup.md): GitHub App, Static Web App, branch protection, editors
- [Sign-in providers](docs/auth.md)
- [Security model](docs/security.md): what the API allows, and known limitations
- [Architecture](docs/architecture.md): how it works and why

## Upgrading

The workflow pins the version (`npx quillgate@x.y.z build`). To upgrade, change the version there. Each release pins a tested Sveltia CMS version.

## License

[MIT](LICENSE)
