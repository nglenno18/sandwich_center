# Design: Chicagoland Sandwich Log

Status: Approved 2026-12-15 · Built M1–M8 (see Build status) · Owner: Nolan
Requirements: [docs/requirements/sandwich-log.md](../requirements/sandwich-log.md)

## Context

Nolan keeps a hand-written Google Doc of ~50 sandwiches from ~40 Chicagoland shops, with 45 photos and a to-try list. It has no dates, ratings, or real locations, and it's hard to browse. We're building a phone-friendly web app with a map, a filterable list, ratings, and a fast "add sandwich" form. A Google Sheet stays the source of truth, only Nolan can write, friends can browse read-only, and it costs $0/month.

## Decisions

| # | Topic | Options considered | Choice | Why |
|---|---|---|---|---|
| D1 | Source of truth | Google Sheet · Cloudflare D1 · JSON in repo | **Google Sheet** (decided in requirements) | Nolan can read and edit it directly; free. |
| D2 | API to the Sheet | Published CSV + Apps Script for writes · Apps Script for reads and writes · Sheets API with a service account | **One Apps Script web app** (`doGet` for reads, `doPost` for writes), deployed "execute as Nolan, anyone can call" | One deployable, no secrets in the repo, free quotas far exceed our use. |
| D3 | Write auth | Shared password · Google Identity Services (GIS) ID token · Apps Script "only me" access | **GIS sign-in in the app; the script verifies the ID token** (audience = our OAuth client ID, email = owner email in Script Properties) | Real Google sign-in, read path stays public, the client ID isn't a secret. |
| D4 | Frontend stack | React · Preact · Svelte · vanilla | **Vite + TypeScript + Preact** | Small bundle for phones, familiar JSX, easy to test with Vitest. |
| D5 | Map | Leaflet + OSM tiles · MapLibre + vector tiles · Google Maps JS | **Leaflet + OpenStreetMap tiles**, marker clustering | Free, no API key, light. Fine at personal traffic levels. |
| D6 | Geocoding | Nominatim · Google Maps API key · Apps Script `Maps.newGeocoder()` | **Apps Script `Maps` service** for new shops in the form; **researched and hand-checked addresses** for the import | No key, free quota, and import addresses are reviewed by a person anyway. |
| D7 | Photos | Drive · Cloudflare R2 · in repo | **Google Drive folder**, files shared "anyone with link", shown via Drive thumbnail URLs | Decided in requirements; free; client resizes to ~1600px JPEG before upload. |
| D8 | Import path | Write to Sheet from CLI · Manual paste · Bundle + Apps Script importer | **Python script builds an import bundle** (JSON + photos), Nolan uploads the folder to Drive once, and runs `importFromDrive()` in the Apps Script editor | No CLI credentials needed; upsert by stable IDs makes reruns safe (R36). |
| D9 | Wishlist storage | Separate tab · `status` on Shops | **`status` column on Shops** (`wishlist` / `visited`) | Logging a visit flips it automatically (R26); one pin per shop. |
| D10 | Load speed | Fetch every time · Cache | **localStorage cache, then refresh in background** | Apps Script reads take 1–3 s; the app shows cached data instantly. |
| D11 | Hosting | Cloudflare Pages (decided) | **Cloudflare Pages** building from the private repo on push to `main` | Decided in requirements; free; preview deploys per branch. |

## Architecture

```mermaid
flowchart LR
  subgraph Phone["Browser / home-screen app"]
    UI[Preact UI<br/>map · list · filters · stats · form]
    Cache[(localStorage cache)]
    GIS[Google sign-in<br/>Nolan only]
  end
  CF[Cloudflare Pages<br/>static files] --> UI
  UI -- "GET ?action=all (public)" --> AS[Apps Script web app]
  UI -- "POST {idToken, action, data}" --> AS
  GIS -. ID token .-> UI
  AS -- verify token --> TI[Google tokeninfo]
  AS <--> SH[(Google Sheet<br/>Shops · Sandwiches · Visits · Lists)]
  AS <--> DR[(Drive folder<br/>photos)]
  AS -- new shop address --> GEO[Apps Script Maps geocoder]
  UI -- img src --> DR
  subgraph Import["One-time import (repeatable)"]
    DOCX[Sandwich Log .docx] --> PY[Python import script] --> B[import bundle<br/>bundle.json + photos]
  end
  B -- Nolan uploads to Drive, runs importFromDrive --> AS
```

**Components**

| Component | Location | Responsibility |
|---|---|---|
| Web app | `web/` | UI, filtering/grouping/sorting/stats (pure TS in `web/src/domain/`), cache, sign-in, photo resize. |
| Apps Script | `apps-script/` (TS, deployed with `clasp`) | `doGet` returns all data as JSON; `doPost` does authenticated `upsertVisit`, `upsertShop`, `uploadPhoto`, `geocode`, `confirm`. Core logic in plain TS modules with thin GAS wrappers so it can be unit-tested. |
| Importer | `import/` (Python) | Parse docx → entries, attach photos, apply curated shop data, photo dates, draft scores, wishlist, compare links → `bundle.json`. |
| Curated data | `import/curated/shops.yaml`, `import/curated/scores.yaml` | Researched addresses/lat-long/neighborhood/chain flag and draft scores/tags per entry, reviewed by Nolan. |

**Data flow**
- *Read:* app loads → renders cached data → `GET` refreshes → re-render and save cache.
- *Write:* Nolan signs in → form submits → photo uploaded first (returns Drive file ID) → `upsertVisit` writes rows → app re-fetches.
- *Sheet edits:* Nolan edits the Sheet by hand → next app load picks them up (R4).

## Data model

Sheet tabs (row 1 = headers; IDs are stable slugs so imports upsert).

**Shops**

| Field | Type | Notes |
|---|---|---|
| shop_id | string | slug, e.g. `j-p-grahams-downers-grove` |
| name | string | |
| status | enum | `visited` · `wishlist` |
| address | string | |
| lat, lng | number | |
| geography | string | neighborhood or suburb (R9) |
| area_type | enum | `chicago` · `suburb` |
| chain | enum | `chain` · `local` (R8) |
| chain_override | bool | true if Nolan set it by hand |
| location_confirmed | bool | false for guessed multi-location shops (R7) |
| wishlist_note | string | e.g. "make their own bread" |

**Sandwiches** (one per distinct sandwich)

| Field | Type | Notes |
|---|---|---|
| sandwich_id | string | slug |
| shop_id | string | empty for homemade |
| name | string | |
| homemade | bool | R13 |
| description | string | menu description, verbatim |
| shape | enum | Sub / roll · Sliced bread · Focaccia / flatbread square · Wrap / other |
| prep | enum | Cold · Toasted · Pressed (panini) · Hot / melted |
| bread | string | value from Lists tab |
| meat | string | value from Lists tab |
| compare_to | string | comma-separated sandwich_ids (R21) |
| compare_text | string | outside references, e.g. "like Portillo's" |

**Visits** (one per time eaten)

| Field | Type | Notes |
|---|---|---|
| visit_id | string | `<sandwich_id>-<n>` |
| sandwich_id | string | |
| date | date | empty for old entries with no photo date |
| date_quality | enum | `exact` · `unknown` (R5, see Date handling) |
| overall | int 1–10 | |
| bread_score, fillings_score, value_score | int 1–5 | optional |
| score_status | enum | `draft` · `confirmed` (R11) |
| mods | string | |
| notes | string | verbatim from doc for imports |
| price | number | optional (R22) |
| photo_id | string | Drive file ID |
| source_order | int | position in the doc (import only, keeps doc order for undated entries) |

**Lists**: columns `bread`, `meat` holding dropdown values; the form can append new ones (R12).

**Example record (as the API returns it)**

```json
{
  "shop": {"shop_id": "j-p-grahams-downers-grove", "name": "J.P. Graham's", "status": "visited",
           "address": "5101 Main St, Downers Grove, IL", "lat": 41.79, "lng": -88.01,
           "geography": "Downers Grove", "area_type": "suburb", "chain": "local", "location_confirmed": true},
  "sandwich": {"sandwich_id": "jp-grahams-turkey-club", "shop_id": "j-p-grahams-downers-grove",
               "name": "Turkey Club", "homemade": false, "shape": "Sliced bread", "prep": "Toasted",
               "bread": "Sourdough", "meat": "Turkey", "compare_to": "red-star-italian", "compare_text": ""},
  "visits": [{"visit_id": "jp-grahams-turkey-club-1", "date": "2022-05-14", "date_quality": "exact",
              "overall": 8, "bread_score": 4, "fillings_score": 4, "value_score": 3, "score_status": "draft",
              "mods": "no tomato", "notes": "Bread was great...", "price": null, "photo_id": "1AbC..."}]
}
```
(Values illustrative.)

## Date handling (R5, changed by Nolan 2026-12-15)

Nolan decided not to estimate dates. This replaces the R5 "estimate from doc order" fallback.
1. Photo anchors: originals Nolan exports from Google Photos (Takeout zips) are matched to doc photos with ORB keypoints + RANSAC, because the doc's photos are cropped and a whole-image hash can't match a crop. A match gives an `exact` date (EXIF, else the Takeout sidecar in Chicago time); a doc photo that matches originals with different dates stays undated. `python -m sandwich_import.dates` writes `dates.json`, and `applyDatesFromDrive` fills only visits that have no date, so it can run after the import without touching anything else.
2. Every other old entry stays **undated** (`date` empty, `date_quality = unknown`). `source_order` is kept so the import can still sort them in doc order.
3. New entries from the app always get a date (defaults to today).
4. In the UI, "sort by date" puts undated entries last (in doc order), stats "visits per year" shows an "Undated" bar, and Nolan can add a date by editing a visit.

## UI/UX

| Screen | Key interactions |
|---|---|
| **Home (map + list)** | Phone: map on top (~40% height), card list below; desktop: side by side. Pins coloured by best score at the shop; wishlist pins hollow (R24). Tapping a pin scrolls to and highlights that shop's cards. Filter chips bar (bread, meat, shape, prep, geography, chain/local, score range, visited/wishlist, homemade) applies to map and list (R15). Group-by and sort menus (R16, R17). "Near me" asks for location once. |
| **Sandwich detail** | Photo, description, mods, notes, scores (bars), tags, compare-to links, visits timeline with score line (R18, R20). Nolan sees Edit and "Confirm draft". |
| **Wishlist** | List of wishlist shops sorted by distance (R25), note, "Log a sandwich here" button. |
| **Stats** | Averages by bread, meat, geography; chain vs local; top shops; visits per year bar chart (R23). |
| **Add / edit sandwich** (Nolan only) | Shop picker with search, "New shop" with address lookup; sandwich picker (new or existing → new visit); name, description, mods, notes; photo from camera/gallery; overall 1–10 slider and three 1–5 taps; shape/prep/bread/meat dropdowns (add new); price; date (default today). Save in one tap. Target < 2 min (R30). |
| **Review queue** (Nolan only) | Lists draft scores and unconfirmed locations to confirm in a few taps (open questions 3, 4). |

PWA manifest + service worker so it installs to the home screen and opens offline with cached data (R19).

## Test plan

| Level | Tooling | What |
|---|---|---|
| Unit (web) | Vitest | Filter, group, sort (incl. distance), best-score per shop, stats aggregates, API response parsing, cache logic. |
| Unit (Apps Script) | Vitest on plain TS modules with fake Sheet/Drive | Row ↔ object mapping, upsert-by-ID, token check (accept owner, reject other email / wrong audience / expired), wishlist auto-flip. |
| Unit (import) | pytest | Docx parsing on a trimmed fixture docx, "2nd time" split, TODO parsing incl. strikethrough, photo-date matching, compare-link detection, deterministic IDs. |
| Integration | Playwright against built app + mocked API | Load → filter → map/list update; add-sandwich flow posts the right payload; read-only mode hides edit controls. |
| Live checks (manual) | Staging Sheet | Deploy script to a test Sheet; read, write, photo upload, geocode; rerun import twice → same row counts. |
| Acceptance (manual, Nolan) | Phone | Success criteria from requirements. |

**Requirement → test mapping**

| R# | Test |
|---|---|
| R1, R4 | Live: edit cell in Sheet → visible in app; app write → row in Sheet |
| R2 | pytest: fixture docx → expected entries; Live: ~50 visits imported |
| R3 | pytest: every photo assigned to one entry; Live: 45 photos in Drive and visible |
| R5 | pytest: photo-matched entries get exact dates, the rest stay undated; Unit: undated sort last, "Undated" bucket in stats |
| R6, R7, R9 | pytest: every shop in bundle has address, lat/lng, geography; multi-location shops flagged |
| R8 | Unit: chain rule default + override respected |
| R10, R11 | Unit: score validation ranges; import marks `draft` |
| R12 | Unit: enum validation; Playwright: add new bread value |
| R13 | Unit: homemade excluded from map, toggle in filter |
| R14 | Playwright: pins and cards rendered, pin colour by best score |
| R15, R16, R17 | Unit: filter/group/sort; Playwright: chips update both views |
| R18, R20 | Playwright: detail shows all visits and trend |
| R19 | Manual: Lighthouse PWA installable; add to home screen on phone |
| R21 | pytest: compare links detected; Playwright: link navigates |
| R22 | Unit: optional price round-trips |
| R23 | Unit: stats aggregates on fixture data |
| R24, R25, R26 | Unit: distance sort, auto-flip on visit; Playwright: hollow pins |
| R27 | pytest: TODO strike-through → visited; Lunch Heroes → visited |
| R28, R30 | Playwright: full add flow; Manual: time on phone < 2 min |
| R29 | Unit: token check; Playwright: no edit UI when signed out |
| R31 | Playwright: add wishlist shop |
| R32 | Manual: no billing enabled anywhere; only free tiers |
| R33, R35 | Manual: push to main deploys; repo private |
| R34 | CI: secret scan (gitleaks) on every PR |
| R36 | pytest: bundle deterministic; Unit: upsert twice = same rows; Live: rerun import |
| R37 | CI runs all unit + Playwright tests on every PR |

## Build plan

Each milestone is a PR with passing tests.

| # | Milestone | Done when |
|---|---|---|
| M1 | **Scaffold & deploy**: `web/` with Vite + TS + Preact, Vitest, Playwright, ESLint; GitHub Actions CI (tests + gitleaks); Cloudflare Pages connected to `main`. | CI green; Pages URL shows a placeholder page. |
| M2 | **Domain logic**: types, filter/group/sort/distance, best-score, stats, with fixture data. | Unit tests for R13–R17, R23, R25 pass. |
| M3 | **Apps Script read API + Sheet template**: `apps-script/` with clasp, tab setup function, `doGet` JSON, row mapping. Deployed against a test Sheet. | Unit tests pass; `curl` of the web app URL returns seeded data. |
| M4 | **Importer**: parse docx, photos, TODO list, 2nd visits, compare links, curated shops (researched addresses) and draft scores/tags, photo dates (others undated), `bundle.json`; `importFromDrive()` upsert. | pytest green; Nolan runs import into the real Sheet; ~50 visits, ~40 shops, 6 wishlist, 45 photos; rerun adds nothing. |
| M5 | **Browse UI**: map + list + filter chips + group/sort + near me + detail view + wishlist screen, reading live data with cache. | Playwright browse tests pass; Nolan can filter "local + baguette + toasted" on his phone. |
| M6 | **Sign-in & writes**: GIS sign-in, token check, add/edit sandwich form, photo resize + upload, new shop geocode, add wishlist shop, review queue. | Token/upsert unit tests and add-flow Playwright test pass; Nolan logs a real sandwich with a photo in under 2 min and sees it in the Sheet. |
| M7 | **Stats & visit history**: stats page, score trend per sandwich, compare-to links. | Stats unit tests pass; page matches hand-checked numbers. |
| M8 | **PWA & polish**: manifest, icons, service worker, offline cached read, performance pass, merge to `main`. | Installs to home screen; Lighthouse PWA + performance ≥ 90 on mobile; Nolan signs off on success criteria. |

**Setup Nolan does once** (guided in M1, M3, M6): connect the repo in Cloudflare Pages; create the Sheet and Drive folder; run `clasp login` or paste the script; create a free Google Cloud OAuth client ID for sign-in; upload the import bundle folder and run the importer.

## Build status

| # | Status | Notes |
|---|---|---|
| M1 | Done | CI green. Cloudflare Pages connect is a one-time click by Nolan. |
| M2 | Done | |
| M3 | Done | Live deploy by Nolan (SETUP.md). |
| M4 | Done | 53 sandwiches, 56 visits, 49 shops (4 wishlist), 45 photos; 2 photo-dated visits. 17 locations flagged to confirm. |
| M5 | Done | No marker clustering: ~50 pins read fine without it. |
| M6 | Done | Review queue confirms draft scores and locations; address fixes are made in the Sheet. |
| M7 | Done | Visit history and trend shipped with the detail view in M5. |
| M8 | Done | Manifest, icons, service worker (offline shell). Lighthouse not run in CI; check on the live URL. |

## Risks & open questions

| Risk / question | Mitigation |
|---|---|
| Apps Script reads are slow (1–3 s cold) | Local cache shows data instantly; one bulk `GET`. |
| CORS quirks with Apps Script `POST` | Send `Content-Type: text/plain` to avoid preflight; covered by live check in M3. |
| Drive thumbnail URLs are an unofficial format and could change | Isolate URL building in one function; fall back to `uc?export=view`. |
| OSM tile usage policy | Personal traffic is tiny; attribution included; can swap to another free tile provider in one line. |
| Photo-to-entry matching for dates is fuzzy | Perceptual hash + manual review list in the import report. |
| Researched addresses may be wrong for chains | `location_confirmed=false` + review queue (R7). |
| Open: original photos from Google Photos | Until uploaded, old entries stay undated; rerun import later to add exact dates. |
| Decided: dates | No estimates; undated until a real date is known (Nolan, 2026-12-15). |
| Decided: starting meat list | Turkey, Ham, Chicken, Italian cold cuts, Roast beef, Other (Nolan, 2026-12-15). |
| Decided: setup | Nolan will do the one-time Cloudflare and Google setup clicks. |
| Open: `main` branch | Repo has no `main`; M1 creates it from the approved docs. |
