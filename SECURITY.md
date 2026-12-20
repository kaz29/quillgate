# Security policy

quillgate sits between editors and your GitHub repository, so security reports are welcome and taken seriously.

## Reporting a vulnerability

Please **do not open a public issue**. Report privately through GitHub: **Security → Report a vulnerability** on https://github.com/kaz29/quillgate.

Include the quillgate version, the sign-in provider, and steps to reproduce. You will get an acknowledgement within a week.

## Scope

In scope: the quillgate API (policy bypasses, CSRF, authentication or role bypasses, token exposure), the generated Static Web Apps configuration, and the CLI.

Vulnerabilities in Sveltia CMS, Azure Static Web Apps or GitHub should go to those projects. The [security model](docs/security.md) lists known limitations that are by design.

## Supported versions

Fixes are released for the latest minor version.
