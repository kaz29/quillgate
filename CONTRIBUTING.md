# Contributing

Thanks for your interest in quillgate.

## Development

Requirements: Node.js 22+, pnpm 10.

```bash
pnpm install
pnpm test        # unit tests (policy, configuration, init)
pnpm typecheck
pnpm build       # bundles the CLI and the API into packages/quillgate/dist
pnpm e2e         # packs the package, installs it, runs init + build in sample repositories
```

The package lives in `packages/quillgate`:

| Path | |
|---|---|
| `src/cli.ts` | Command-line interface |
| `src/core/` | `init`, `build`, `dev`, settings and Static Web Apps configuration |
| `src/api/` | Azure Functions: `auth`, `github` (proxy), `roles`; `lib/` holds the policies |
| `assets/`, `templates/` | Files copied into the admin and into users' repositories |

To try the admin against a real repository, run `quillgate dev` in a test repository with `GH_APP_ID`, `GH_INSTALLATION_ID` and `GH_APP_PRIVATE_KEY` exported (see `quillgate dev` output for signing in).

## Changes to the API policy

The policies in `src/api/lib/policy.ts` and `graphqlPolicy.ts` are the security boundary. Pull requests that widen them need a test for the new case, a note on why Sveltia needs it, and an update to `docs/security.md`.

## Pull requests

- Keep changes focused, with tests.
- Update the English docs; the Japanese docs (`README.ja.md`, `docs/ja/`) may follow in a separate pull request.
