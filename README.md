# Chicagoland Sandwich Log

A phone-friendly map and log of sandwiches, backed by a Google Sheet.

- Requirements: [docs/requirements/sandwich-log.md](docs/requirements/sandwich-log.md)
- Design and build plan: [docs/design/sandwich-log.md](docs/design/sandwich-log.md)

## Layout

| Folder | What |
|---|---|
| `web/` | Static web app (Vite + TypeScript + Preact), deployed to Cloudflare Pages |
| `apps-script/` | Google Apps Script API for the Sheet and Drive (from M3) |
| `import/` | One-time importer for the original Google Doc (from M4) |

## Develop

```sh
cd web
npm install
npm run dev        # local server
npm test           # unit tests (Vitest)
npm run lint
npm run test:e2e   # Playwright; set PW_CHROMIUM_PATH to use a preinstalled Chromium
```

## Deploy (Cloudflare Pages)

In the Cloudflare dashboard: Workers & Pages → Create → Pages → Connect to Git → pick `nglenno18/sandwich_center`, then:

| Setting | Value |
|---|---|
| Production branch | `main` |
| Framework preset | None |
| Build command | `npm ci && npm run build` |
| Build output directory | `dist` |
| Root directory | `web` |
| Environment variable | `NODE_VERSION` = `22` |

Every other branch gets a preview URL automatically.
