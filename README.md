# Chicagoland Sandwich Log

A phone-friendly map and log of sandwiches, backed by a Google Sheet.

- Requirements: [docs/requirements/sandwich-log.md](docs/requirements/sandwich-log.md)
- Design and build plan: [docs/design/sandwich-log.md](docs/design/sandwich-log.md)

## Layout

| Folder | What |
|---|---|
| `web/` | Static web app (Vite + TypeScript + Preact), deployed to Cloudflare Pages |
| `apps-script/` | Google Apps Script API for the Sheet and Drive |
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

## Google Sheet + Apps Script (one-time setup)

1. Create a new Google Sheet in your account, e.g. "Sandwich Log".
2. In the Sheet: Extensions → Apps Script. Delete the starter code.
3. Build the script: `cd apps-script && npm install && npm run build`. Paste `dist/Code.js` into `Code.gs`.
   In Project Settings, tick "Show appsscript.json" and paste `dist/appsscript.json` into it.
   (Or use `clasp`: `npx clasp login`, `npx clasp clone <scriptId> --rootDir dist`, then `npm run push`.)
4. Run `setupSheet` once from the editor and approve the permissions. It creates the Shops, Sandwiches,
   Visits and Lists tabs with headers and dropdowns.
5. Deploy → New deployment → Web app. Execute as: **Me**. Who has access: **Anyone**. Copy the `/exec` URL.
6. In Cloudflare Pages → Settings → Environment variables, add `VITE_API_URL` = that URL, then redeploy.

Check it: `curl -L "<exec URL>?action=ping"` should print `{"ok":true,"version":1}`.
The Sheet itself stays private; the script only exposes the data the app shows.
