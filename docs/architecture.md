# Architecture

[日本語](ja/architecture.md)

How quillgate works, and why it is built this way. For the rules the API enforces, see [security.md](security.md).

## Pieces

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

| Part | Where it lives | What it does |
|---|---|---|
| Sveltia CMS | `.quillgate/admin/` (built) | The whole editing UI. Its main bundle is pinned by the quillgate release and served from the Static Web App. Some features load more code from public CDNs at runtime ([security.md](security.md#third-party-resources)). |
| `index.html` | `.quillgate/admin/` | Loads `config.yml` and points Sveltia's GitHub backend at the API on the same origin (`api_root`, `graphql_api_root`, `auth_endpoint`). |
| `staticwebapp.config.json` | `.quillgate/admin/` | Sign-in provider, role on every route, 401 redirect. Generated from `quillgate.json`. |
| API | `.quillgate/api/` | `auth` (sign-in handshake), `github` (proxy with policy), `roles` (role source for OIDC). One bundled file; no `npm install` on deploy. |
| `quillgate.runtime.json` | `.quillgate/api/` | Repository, branch and role for the API, from the same `quillgate.json` as the CMS, so the two cannot disagree. |

## Decisions

**Sveltia CMS rather than Decap CMS.** Sveltia's GitHub backend commits through GraphQL `createCommitOnBranch`, which produces commits signed by GitHub and needs fewer, more predictable calls. Its editorial workflow is pull requests with labels, which maps directly onto a branch policy.

**A GitHub App rather than OAuth or personal tokens.** Editors need no GitHub account, and the token is scoped to one repository, short-lived, and never in the browser. The cost is that commits are authored by the App's bot; the editor is recorded as `Co-authored-by`.

**Static Web Apps authentication rather than the CMS's own.** Sveltia expects an OAuth popup that returns a token. quillgate answers that popup itself once Static Web Apps has signed the user in, and the API ignores the token it hands out. Who is an editor is decided by Static Web Apps roles, outside the CMS.

**Policy at the API, not only at GitHub.** Rulesets protect the published branch, but an installation token with Contents write could still create arbitrary branches, delete them, or change other files through other endpoints. The API narrows the token down to what the editorial workflow needs: `cms/*` branches, pull requests into the default branch, and labels.

**Same-origin checks instead of a CSRF token.** Static Web Apps replaces the `Authorization` header before it reaches managed functions (the local emulator does not), so the header Sveltia sends cannot be used. Browsers always send `Sec-Fetch-Site`, which page scripts cannot set.

**Repository settings in a file, secrets in app settings.** The repository and branch are written into both the CMS configuration and the API at build time. Only secrets live in the Static Web App, so renaming the repository is a commit, not a portal change.

**A separate Static Web App for the admin.** The site keeps its own hosting and needs no authentication or API. The admin can be locked down completely without affecting it.

**Images in the repository.** Sveltia's default media library commits images with the entry, so they are reviewed and published with it. JPEG and PNG are converted to WebP in the browser before upload. Large media libraries may outgrow the site host's size limit; an external store (for example Azure Blob Storage, which Sveltia supports) is a possible extension.

## Facts worth knowing

Collected while building quillgate; they explain several of the decisions above.

- Sveltia appends `/api/v3` to any non-default `api_root`. The API strips it. `graphql_api_root` ending in `/graphql` is used as is.
- With an installation token, the repository's `permissions` all come back `false`, and `GET /user` returns 403. The API reports push access and answers `/user` from the signed-in user.
- When moving an entry to Ready, Sveltia also tries to approve the pull request. The API denies it; Sveltia logs a warning and continues.
- Sveltia saves empty optional fields as empty strings (`field: ''`). Site generators should treat empty values as missing.
- Sveltia's `datetime` widget saves values without a time zone (`2026-01-01T09:00:00`); YAML parsers read them as UTC.
- Static Web Apps reads roles at sign-in. After inviting someone who is already signed in, they must sign out and in again.
- Static Web Apps managed functions support Node.js up to 22.
