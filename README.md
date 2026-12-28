# Chicagoland Sandwich Log

A phone-friendly map and log of sandwiches, backed by a Google Sheet.

- Requirements: [docs/requirements/sandwich-log.md](docs/requirements/sandwich-log.md)
- Design and build plan: [docs/design/sandwich-log.md](docs/design/sandwich-log.md)

## Layout

| Folder | What |
|---|---|
| `web/` | Static web app (Vite + TypeScript + Preact), deployed to Cloudflare Pages |
| `apps-script/` | Google Apps Script API for the owner's Sheet and Drive |
| `worker/` | Cloudflare Worker: serves the app, and keeps each other signed-in person's own log in D1 |
| `import/` | Importer for the original Google Doc (Python) |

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

If your dashboard only offers **Workers** (newer accounts): Create → Import a repository → pick this repo. The live
setup (Worker `sandwich-center`) uses:

| Setting | Value |
|---|---|
| Root directory | *(empty: repo root, see root `package.json` and `wrangler.jsonc`)* |
| Build command | `npm run build` |
| Deploy command | `npx wrangler deploy` |
| Non-production branch deploy command | `npx wrangler versions upload` |
| Production branch | `claude/project-thread-jdphd0` (the repo's default branch; must match, or merges deploy as previews only) |
| Build variables | `NODE_VERSION=22`, `VITE_API_URL`, `VITE_GOOGLE_CLIENT_ID` |

`VITE_*` values are baked in at build time, so a change to them needs a new build.

### Detour place suggestions

Both route fields search saved shops on the device after two characters. After three characters and a
400 ms pause, the browser sends the typed text to [Photon](https://github.com/komoot/photon#demo-server).
Suggestions use a fixed Chicago bias and a US filter. The request excludes credentials, the log and
the device's GPS coordinates. Only the last completed response per field stays in memory while editing.
The existing trip session stores the chosen locations and their display details when you plan the trip.

The default Photon demo endpoint is for very occasional searches. For regular traffic, set
`VITE_PHOTON_URL` to a dedicated Photon forward-search URL (including `/api/`) with browser access
enabled and rebuild. The URL is public, so keep secrets out of it. If suggestions are unavailable,
saved matches and manual Go still work independently. Only Go can send unresolved free text to
[Nominatim](https://operations.osmfoundation.org/policies/nominatim/) for a Detour endpoint.
Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).

### Everyone else's logs (Cloudflare D1)

Signed out, the app shows the owner's log from the Sheet as a demo. Anyone else who signs in with Google gets an
empty log of their own, kept by the Worker (`worker/`) in a D1 database at `/api`. The Apps Script decides who the
owner is (`OWNER_EMAIL`); every other account is a member.

- The first `npx wrangler deploy` creates the `sandwich-center` D1 database by itself (no `database_id` in
  `wrangler.jsonc`), and the Worker makes its tables on first use. Nothing to set up by hand.
- `GOOGLE_CLIENT_ID` in `wrangler.jsonc` must match `VITE_GOOGLE_CLIENT_ID`.
- Photos are stored in D1 (the app shrinks them to 1600 px first), and geocoding uses OpenStreetMap. Storefront
  photos from Google Places stay owner-only.
- Local: `cd worker && npm install && npm test`; `npm run dev` runs the Worker with a local D1 (build `web/` first).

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

### Google Places (storefront photos and new shops)

With `PLACES_API_KEY` set in Script Properties (Places API (New) enabled on its Cloud project), the script
fetches storefront photos (`action=shopPhotos`) and searches Google for sandwich shops for New mode and the area
pages (`action=places`, `action=placesByName`). Searches run on a fixed grid of map tiles and are kept in a
"Places cache" tab (made on first use) for 30 days, so each part of the map costs one Google search a month. At
most 150 Google calls a day go out; past that the app shows OpenStreetMap results only until the next day.

Shops can be flagged as chains from New mode ("Chain?") so they're left out. The owner's flags count at once;
anyone else's wait in the Chains tab until the owner approves them under "Chains you hide" in New mode.

After changing the script, redeploy it without changing the URL: `npm run build`, paste `dist/Code.js` into
`Code.gs`, then Deploy → Manage deployments → edit (pencil) → Version: New version → Deploy.

## Importing the original Google Doc

1. Download the doc as .docx. Build the bundle:
   ```sh
   cd import && pip install -r requirements.txt
   python -m sandwich_import "Official Chicagoland Sandwich Log.docx" --out out/sandwich-import
   ```
   Optional: `--originals <folder>` with original photos exported from Google Photos. Matching photos give
   those sandwiches real dates. Everything else stays undated.
2. Read `out/sandwich-import/report.md`: locations to confirm, missing tags, unscored entries.
3. Upload the whole `sandwich-import` folder to the top level of Google Drive.
4. In the Apps Script editor, run `importFromDrive`. It copies photos into a "Sandwich Log Photos" folder
   (shared by link so the app can show them), looks up coordinates, and fills the Sheet.

Re-running is safe: rows are matched by ID and only blank cells are filled, so edits made in the Sheet or
the app are kept. Shop addresses, tags and draft scores live in `import/curated/*.yaml`.

### Adding dates to imported visits later

The doc's photos have no dates, so old visits are undated. Their originals in Google Photos do.

1. Google Takeout (takeout.google.com) → Deselect all → Google Photos → "All photo albums included" →
   pick only the "Photos from <year>" albums the log covers → export as .zip. Download every zip.
2. Match them (zips can be used as-is, nothing needs unzipping):
   ```sh
   cd import && pip install -r requirements.txt
   python -m sandwich_import.dates "Official Chicagoland Sandwich Log.docx" ~/Downloads/takeout-*.zip
   ```
   Doc photos are cropped, so matching uses keypoints (ORB + RANSAC), not a whole-image hash. Dates come from
   EXIF, else Takeout's JSON sidecar (Chicago time). A photo that matches two originals with different dates
   is left undated. Check `out/sandwich-dates/report.md`.
3. Put `out/sandwich-dates/dates.json` in the `sandwich-import` folder in Drive, then run `applyDatesFromDrive`
   in the Apps Script editor. It only fills visits with no date; dates already in the Sheet are kept.
