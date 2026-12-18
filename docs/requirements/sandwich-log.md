# Requirements: Chicagoland Sandwich Log

Status: Draft for review · Owner: Nolan · Date: 2026-12-15

## Summary

Turn Nolan's hand-written "Official Chicagoland Sandwich Log" (a Google Doc with ~50 entries, 45 photos, and a TODO list of shops to try) into a phone-friendly web app. The app shows every sandwich on a map of Chicagoland and in a filterable list. It adds ratings, real shop locations, and dates. New sandwiches can be logged from a phone. A Google Sheet is the single source of truth, and the whole system runs at $0/month.

## Users & goals

- **Primary user: Nolan.** Logs, rates, and browses his own sandwiches and keeps a list of shops to try.
- **Secondary users: friends with the link.** Signed out, they browse Nolan's log as a demo. Signing in with Google gives them an empty log of their own (added Dec 2026, see R29).
- **Goals**
  1. A better visualization than a long doc: map, photos, scores, filters.
  2. Answer questions like "best local toasted baguette sandwich near me" in a few taps.
  3. Make logging a new sandwich fast and consistent, with dates and ratings from now on.

## Source data (as found)

- ~50 sandwich entries from ~40 shops (Chicago neighborhoods plus suburbs such as Downers Grove, Hinsdale, Lombard, Darien, Woodridge, Melrose Park), plus 2 homemade recipes.
- Each entry has: shop name, sometimes a sandwich name and location hint, the menu description, Nolan's modifications, and free-form notes (bread, quality, taste). Some entries have a "2nd time" follow-up.
- 45 embedded photos. 43 are PNGs with no date metadata, and 2 are JPGs with capture dates (2021-07, 2026-09).
- First page: a 10-item TODO checklist. 4 items are struck through (visited) and 6 are open. One open item (Lunch Heroes) already has a log entry.
- No dates and no ratings exist today.

## Requirements

### Data & storage

- **R1 (MUST)** A Google Sheet in Nolan's Google account is the source of truth for all sandwiches, shops, and wishlist items.
- **R2 (MUST)** A one-time import converts the Google Doc into the Sheet: one row per sandwich visit, linked to a shop, with the original notes kept verbatim.
- **R3 (MUST)** Photos are stored in Nolan's Google Drive and linked from the Sheet. All 45 existing photos are imported and attached to their entries.
- **R4 (MUST)** Entries created in the app are written to the Sheet. Edits made directly in the Sheet appear in the app.
- **R5 (MUST)** Every sandwich has a date. New entries record the actual date. Existing entries get dates by this method, in order:
  1. Capture dates from original photos that Nolan exports from Google Photos (originals keep their dates), matched to doc entries by image comparison.
  2. Otherwise, a date estimated from the entry's position in the doc. Doc order is assumed chronological, top = oldest.
  Each date is flagged as `exact` or `estimated`.

### Shops & locations

- **R6 (MUST)** Each shop has a real street address and lat/long, found by looking up the shop.
- **R7 (MUST)** For shops with several locations, the most likely location is chosen from the notes and flagged for Nolan to confirm.
- **R8 (MUST)** Each shop is tagged **chain** or **local**. The default rule is 3+ locations = chain, and Nolan can override it.
- **R9 (MUST)** Each shop has a geography: Chicago neighborhood (e.g., Logan Square, West Town) or suburb (e.g., Downers Grove).

### Ratings & tags

- **R10 (MUST)** Each sandwich visit has an **overall score (1–10)** plus optional sub-scores (1–5) for **Bread**, **Fillings**, and **Value**.
- **R11 (MUST)** Existing entries get draft scores derived from the notes, marked `draft` until Nolan confirms or edits them.
- **R12 (MUST)** Each sandwich has:
  - **Shape:** Sub / roll · Sliced bread · Focaccia / flatbread square · Wrap / other
  - **Prep:** Cold · Toasted · Pressed (panini) · Hot / melted
  - **Bread type:** Baguette, French roll/loaf, Hoagie, Sourdough, Ciabatta, Focaccia, Schiacciata, Italian loaf, Wheat, Other. New values can be added from the form.
  - **Meat base:** e.g., Turkey, Ham, Chicken, Italian cold cuts, Other. New values can be added.
- **R13 (MUST)** Homemade sandwiches are their own category (no shop, no map pin) and can be shown or hidden.

### Browsing & visualization

- **R14 (MUST)** The main screen is a map of Chicagoland with a pin per shop, colored by Nolan's best score there, next to a list of sandwich cards (photo, name, shop, score, bread, meat, shape/prep).
- **R15 (MUST)** Filters, applied to both map and list: bread type, meat base, shape, prep, geography, chain vs local, score range, visited vs wishlist, homemade.
- **R16 (MUST)** Group-by in the list: bread type, meat base, geography, chain vs local, shop.
- **R17 (MUST)** Sort by score, date, or distance from the user ("near me").
- **R18 (MUST)** A sandwich detail view shows the photo, full description, mods, notes, scores, tags, date, and every visit to that sandwich.
- **R19 (MUST)** Works well on a phone browser and can be added to the home screen.

### Repeat visits & comparisons

- **R20 (MUST)** A sandwich can have multiple visits, each with its own date, scores, and notes. The detail view shows how the score changed over time. Existing "2nd time" notes are imported as second visits.
- **R21 (MUST)** A sandwich can link to other sandwiches as "compare to" (e.g., "like Red Star", "similar to Berto's"). Comparisons that already appear in the notes are imported as links where the other sandwich is in the log. Outside references such as Portillo's or Panera stay as text.
- **R22 (MUST)** Price paid (optional) per visit.
- **R23 (MUST)** A stats page shows average score by bread type, meat base, and geography, top shops, chain vs local averages, and visits per year.

### Wishlist ("want to try")

- **R24 (MUST)** Wishlist shops show on the map as a distinct (hollow) pin, with an optional note (e.g., "make their own bread").
- **R25 (MUST)** The wishlist can be sorted by distance from the user's current location.
- **R26 (MUST)** Logging a sandwich at a wishlist shop marks it visited automatically.
- **R27 (MUST)** Import: struck-through TODO items are visited, open items become wishlist entries, and open items that already have log entries (Lunch Heroes) are marked visited.

### Logging new sandwiches

- **R28 (MUST)** An "Add sandwich" form on the phone: pick an existing shop or add a new one (address lookup), sandwich name, description, mods, notes, photo (camera or gallery), scores, tags, price, and date (defaults to today).
- **R29 (MUST)** Only Nolan can add to or edit his log, signed in with his Google account. Anyone else who signs in with Google gets their own separate log (Cloudflare D1) and can never change his.
- **R30 (SHOULD)** Logging a typical sandwich takes under 2 minutes.
- **R31 (SHOULD)** Nolan can add a wishlist shop from the phone.

### Platform & cost

- **R32 (MUST)** $0/month total. Only free tiers are used.
- **R33 (MUST)** Static web app hosted on **Cloudflare Pages** (Nolan's existing account), auto-deployed from the private GitHub repo `nglenno18/sandwich_center`.
- **R34 (MUST)** Reads and writes to the Sheet/Drive go through a Google Apps Script web app (or an equivalent free Google mechanism). No Google credentials or secrets are committed to the repo.
- **R35 (MUST)** The repo stays private.

### Quality

- **R36 (MUST)** The import is repeatable and tested (re-running it doesn't create duplicates).
- **R37 (SHOULD)** Automated tests cover filtering, grouping, scoring, and the sheet sync layer, following the standard build process.

## Out of scope

- Comments, likes, or social features between users' logs.
- Pulling in Yelp or Google reviews or ratings.
- A native App Store or Play Store app.
- Anything with a recurring cost.

## Open questions

1. **Original photos:** Nolan to export the sandwich photos from Google Photos as originals (keeping dates) and upload them. Until then, dates are estimated from doc order.
2. **Date range for estimates:** if photos can't be found, what years does the log roughly span (first JPG suggests mid-2021)?
3. **Shop locations:** Nolan confirms the flagged multi-location shops after import.
4. **Draft scores:** Nolan reviews and confirms the draft scores after import.
5. **Meat base list:** confirm the starting values (Turkey, Ham, Chicken, Italian cold cuts, Other).

## Success criteria

- All ~50 existing entries are in the Google Sheet with an address, a photo, a draft score, and bread/meat/shape/prep tags.
- Nolan can open the link on his phone, filter (e.g., "local + baguette + toasted"), and see the results on the map.
- Nolan can log a new sandwich with a photo in under 2 minutes, and it appears in the Sheet.
- Running cost is $0/month.
