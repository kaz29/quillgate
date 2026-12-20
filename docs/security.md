# Security model

[日本語](ja/security.md)

quillgate's job is to let people without GitHub accounts edit content while keeping everything they do reviewable. This page describes what protects what, and what is out of scope.

## Who can reach the admin

- Every route of the admin Static Web App, including the API, requires the editor role (`allowedRoles`). Anonymous visitors are redirected to sign-in.
- Only one sign-in provider is enabled; the others return 404.
- Roles come from Static Web Apps invitations, or from `QUILLGATE_EDITORS` for OpenID Connect. Signing in alone grants nothing.
- The API checks the role again on every request, from the `x-ms-client-principal` header that Static Web Apps sets. Managed functions are only reachable through Static Web Apps, which overwrites that header.

## What reaches the browser

- No GitHub credential. The sign-in popup Sveltia expects returns a placeholder token; the API discards it.
- The API holds the GitHub App private key (an app setting) and exchanges it for short-lived installation tokens (one hour, cached until five minutes before expiry).

## What the API lets through to GitHub

The API is the only path to GitHub. It forwards a request only if it targets the configured repository and passes the policy below; everything else gets 403.

**REST** (`packages/quillgate/src/api/lib/policy.ts`)

| Allowed | Notes |
|---|---|
| All reads (`GET`, `HEAD`) | The token can only read the installed repository |
| Create, move, delete `refs/heads/cms/*` | Editorial workflow branches only |
| `POST pulls` | Only from `cms/*` into the default branch |
| `PATCH pulls/:n`, `PUT pulls/:n/merge` | Draft state and publishing |
| Labels on pull requests | Workflow status (`sveltia-cms/*`); `PATCH issues/:n` only with `labels` |

Denied, among others: writing the default branch or any other branch, the contents API, the Git Data API, commit statuses, reviews, collaborators, hooks, settings.

**GraphQL** (`packages/quillgate/src/api/lib/graphqlPolicy.ts`)

- Queries are allowed.
- Mutations must be on an allow list (`createCommitOnBranch`, `createRef`, draft / ready-for-review, auto-merge on and off) and pass their input as a variable, which is checked: commits only to `cms/*` of the configured repository, refs only under `refs/heads/cms/`. Anything else, including `mergePullRequest`, is denied.

**CSRF** (`packages/quillgate/src/api/lib/csrf.ts`): writes must carry `Sec-Fetch-Site: same-origin` (or, in browsers without it, a matching `Origin`). Static Web Apps replaces the `Authorization` header on the way to managed functions, so it cannot serve as a CSRF token.

## What protects the published branch

1. The API never writes to it; content arrives only by merging a `cms/*` pull request.
2. Your ruleset requires pull requests on it, so neither the App nor anyone else can push directly.
3. Every change is a commit by the App's bot, signed by GitHub, with the editor in a `Co-authored-by` trailer, and visible as a pull request.

Merging is allowed for editors: that is what "publish" means in the CMS. To require a human review before publishing, keep the ruleset's required approvals above 0 and do not add the App to the bypass list. Editors can then prepare pull requests, and someone with GitHub access approves and merges them.

## Third-party resources

The main Sveltia CMS bundle comes from your Static Web App, but Sveltia loads some code and assets from public CDNs while it runs. Editors' browsers fetch them directly; they never pass through the quillgate API and have no access to the GitHub token.

| Host | What | When |
|---|---|---|
| `unpkg.com` | Libraries Sveltia loads on demand: `svgo` (optimizing uploaded SVG files), `pdfjs-dist` (PDF previews), `leaflet` and `terra-draw` (map field), `exifr` (image metadata), `turndown` (pasting HTML as Markdown), `immutable`, `@sindresorhus/transliterate` | When a feature that needs them is used |
| `unpkg.com` | Shiki languages and themes, Sveltia's translation files and UI assets, the latest `@sveltia/cms` version (update notice) | Code highlighting, non-English UI, startup |
| `cdn.jsdelivr.net` | Fonts (Fontsource) | Startup |

What this means:

- Editors' networks must allow these hosts. A Content Security Policy for the admin would have to allow them too (quillgate does not set one).
- The versions of these libraries are chosen by Sveltia CMS, not pinned by quillgate.
- Security alerts for packages in this list (for example `css-what`, a dependency of `svgo`) concern code that runs from the CDN in the editor's browser, on files the editor chose. The copies npm installs with quillgate are never executed.

## Known limitations

- **Deleting from the media library fails** with 403 `createCommitOnBranch: cms/* only`. Outside an entry, Sveltia commits straight to the default branch, which quillgate refuses by design. Delete files through a pull request instead. Uploading directly on the Assets page is expected to fail the same way (not yet confirmed); images added inside an entry work, because they are part of that entry's pull request.
- **Pull request previews are public.** If your site's hosting builds previews of pull requests (Static Web Apps does), unpublished entries are visible at the preview URL to anyone who has it.
- **Editors can publish.** See above.
- **Logs.** The API logs the editor and the operation (not the content) to the Static Web App's Functions logs.

## Reporting a vulnerability

See [SECURITY.md](../SECURITY.md).
