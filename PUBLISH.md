# Publishing

Package: **`@filcuk/planka-mcp`**. Publish to **npm** and **GitHub Packages** separately (`npm publish` does not publish to GitHub).

## First clone and initial publish

```bash
git clone https://github.com/filcuk/planka-mcp.git
cd planka-mcp
npm install
npm run lint
npm run test:run
```

Confirm `package.json` uses `@filcuk/planka-mcp` and `repository.url` points at `filcuk/planka-mcp` (not the upstream fork).

Log in and publish:

```bash
npm login                    # npmjs.com
npm publish                  # npm (from this repo directory — see registry note)
npm run publish:github       # GitHub Packages — needs GitHub token in ~/.npmrc; see .npmrc.example
```

### Registry note

If your `~/.npmrc` sets `@filcuk:registry=https://npm.pkg.github.com`, scoped packages normally publish to GitHub — even with `npm publish` and no flags. This repo includes a project `.npmrc` that sets `@filcuk:registry=https://registry.npmjs.org`, so from this directory:

- `npm publish` or `npm run publish:npm` → **npm**
- `npm run publish:github` → **GitHub Packages**

## New version

```bash
npm version patch            # or minor / major
```

Also bump `server.json` (top-level and each `packages[]` entry) and `SERVER_VERSION` in `src/server.ts` to the same version, then:

```bash
npm publish
npm run publish:github
git push && git push --tags
```

Alternatively, create a GitHub Release (or run the **Publish** workflow manually) to publish to **npm** and **GitHub Packages** via CI.

## CI publish (GitHub Actions)

The **Publish** workflow (`.github/workflows/publish.yml`) runs on release and `workflow_dispatch`. It publishes to both registries after `npm ci` and tests pass.

npm uses **Trusted Publishing** (OIDC), so no npm token or `NPM_TOKEN` secret is needed. One-time setup on npmjs.com:

1. [npmjs.com](https://www.npmjs.com/package/@filcuk/planka-mcp) → package **Settings** → **Trusted Publisher** → **GitHub Actions**.
2. Organization or user: `filcuk`, repository: `planka-mcp`, workflow filename: `publish.yml` (leave environment empty).
3. Optional: under **Publishing access**, require two-factor authentication and disallow tokens, so only the workflow can publish.

The workflow needs `id-token: write` and npm 11.5.1 or later (it upgrades npm before publishing). Provenance is attached automatically.

GitHub Packages uses the built-in `GITHUB_TOKEN` and `npm run publish:github`. The registry must be passed explicitly because `publishConfig` and the repo `.npmrc` point `@filcuk` at npmjs.org.

To publish a version whose release already exists, run the **Publish** workflow manually (`workflow_dispatch`) on the branch or tag that contains the fixed workflow. Re-running an old run reuses the workflow file from that run's tag.
