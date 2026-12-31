# Sandwich Station backlog

## Sandwich wrapper header

- [x] Use the closed and unrolled artwork as the responsive app header. Keep the script logo, marker writing, pointed paper and tape peeking down and right from behind the lower right edge, matching the width of the closed strip.
- [x] Roll the wrapper back up when a link is selected or the user taps elsewhere, including blank parchment. Remove the written close instruction.
- [x] Connect Sandwiches, Stats, Profile and New order. Keep signed-in Review accessible and preserve sign-in and editing rules.
- [x] Check phone and desktop navigation, keyboard and reduced motion, map/list placement and offline use.

Work started on `codex/sandwich-wrapper-header-1227` in a separate `sandwich` checkout from `claude/project-thread-jdphd0` at `d29b46b3ce643441e755a0d7d0a9261e77db6b93`. Merged in [PR #97](https://github.com/nglenno18/sandwich_center/pull/97) at `0cdc6da`.

### Implementation and verification

- Implementation commit `2630f9497d929584badfbf25d68c9f4c82331d47` adds StationHeader, the local WebP artwork and responsive styles. App, AccountMenu, Welcome and ListPeek use the new navigation and header height. New order opens the existing visit form. Profile includes Review for signed-in editors.
- The production web build passed. All 205 Vitest tests and 87 Chromium tests passed, including header, browse, owner and offline checks. Lint reported one pre-existing unused directive in CardList.tsx and no errors.
- Reviewed both menu states at 320, 390, 700 and 1366 pixels wide. The tests use sample data and simulated sessions. Live Google sign-in and physical phones remain unverified.
- Owner approved integration. No separate deployment was requested.

## Compact list controls and transparent header

- [x] Remove the solid background behind the wrapper. Reclaim the banner height when scrolling up through the list, preserving the approved artwork and menu.
- [x] Keep Search, Rank, Near me, Sort and Group directly accessible in one labeled row. Open the search field on demand and preserve any active search and filter settings.
- [x] Verify phone and desktop behavior, narrow widths, map controls, order and grouping, ranking, keyboard access and list scroll restoration.

Work started on `codex/compact-sandwich-controls-1227` in the separate `sandwich` checkout from `claude/project-thread-jdphd0` at `0cdc6da7dd92b78bfa7e36ac0295796a8428cf8b`. Integration and deployment are pending for this change.

### Verification

- Implementation `e9b1dc4680e50a8bcd08bc27226afef06a00e776` updates StationHeader, FilterBar, ListPeek, ShopCard and their styles. The artwork and the filtering, scoring and ranking logic are unchanged.
- The phone menu folds into the existing chip row at the top of the list. The collapsed list controls and filters occupy about 96 CSS pixels together. The active search survives closing its field and works alongside sorting and grouping.
- The production web build, 205 unit tests and 92 browser tests passed. Both map tests that initially missed their pins also passed five isolated repetitions each. Lint reported only the pre-existing unused directive in CardList.tsx.
- Verified the responsive layout in Chromium with sample data at 320, 390, 700 and 1366 pixels wide. Physical devices remain unverified. Owner review is next.

## Detour and Near me performance

- [x] Make Near me respond quickly when a location is already available or a request is in progress. Preserve distance ordering, map behavior and permission handling.
- [x] Reduce Detour waits for saved shops and new places. Keep route coverage, drive times, ordering, opening hours, retry and stretch selection intact. Prevent superseded trips from replacing current results.
- [x] Compare before and after with simulated location and delayed map services. Check failure and retry behavior, the web build and regression tests.

Isolated `sandwich_center` checkout on `codex/faster-near-me-detour-1227` from `claude/project-thread-jdphd0` at `36ad768747d519a56d9e65cd7fd3cdb8201cfe5d` (includes PR #98). The owner approved merge and deployment of the performance changes.

Near me shares a pending lookup and uses the browser timestamp to reuse a granted fix for up to one minute in memory. Manual map locate still refreshes. All three targeted Chromium checks for position reuse, sorting, stale fixes and retry passed.

### Detour changes and verification

- Web implementation `2605be029527ca163b3841195adcd2d147dcf5c0` updates App, Filters, location handling, distance sorting, shop matching, Detour, routing and map requests. The web tests cover request counts, partial results, cancellation, retries, refreshed shops and late responses after sign-out.
- Search for new places overlaps saved-shop timing. Up to one early batch of new stops can appear while another provider is slow. The final search still covers all route boxes and reuses drive times by coordinate. This can split the same work into an additional routing request. The Google search budget and the 10, 20 and 30 minute limits are unchanged.
- Reopening the last successful trip in the same tab within two minutes reuses it if the endpoints, shop data and traffic factor still match. Go and Retry request fresh data. No new persistent location or trip storage.
- The production build, 210 web unit tests and 102 Chromium browser tests passed. Lint reported only the existing unused directive in CardList.tsx. No live GPS, external route providers, physical phone or live sign-in tests.

Median time in milliseconds across three runs per build with simulated location and map services in mobile Chromium. The fixture delays a redundant location request by 1,000 ms, the route by 150 ms, the saved-shop table by 850 ms, discovery by 1,100 ms and the new-shop table by 250 ms. Real device and network times will vary.

| Interaction | Before | After |
| --- | ---: | ---: |
| Near me with a recent fix | 1,003 | 13 |
| Saved Detour stops | 1,030 | 1,023 |
| Full Detour list | 2,395 | 1,534 |
| Reopen the same trip | 1,290 | 34 |

[PR #99](https://github.com/nglenno18/sandwich_center/pull/99) merged at `cf56e8d`. The production JavaScript bundle matched the merged build byte for byte. The owner liked the new features and identified a separate issue with finding places.

## Detour departure and destination search

- [x] Add autocomplete to both Start and End. While typing, show multiple selectable matches with business names, street addresses and towns where available. Make branches with the same name easy to distinguish.
- [x] Use the selected location for routing. Keep My location, Swap, manual address entry, saved shops, previous trips on invalid edits and the fast Detour behavior from #99.
- [x] Check mobile touch and keyboard use, quick edits, slow or missing results, address-only matches, repeated business names and exact coordinates on Go.

The owner approved the search scope from [PR #100](https://github.com/nglenno18/sandwich_center/pull/100). This build incorporates that open documentation change. Work started in the `detour-autocomplete` worktree on `codex/detour-autocomplete-1228` from `claude/project-thread-jdphd0` at `cf56e8dfc0e8f6d1856b92cf69b20ae32104c918`. Merge and deployment require separate approval.

### Implementation and verification

- Implementation `0911664b8e3c576ffb7960714c9ab51dd7f002ff` adds DetourField and detourSearch. The two fields show up to eight saved and Photon suggestions. Selected points retain their coordinates and display details through Go, Swap and Edit. The README covers privacy, the demo service's usage limits and moving to a dedicated endpoint.
- The web build, 222 unit tests and all seven new browser tests passed. Lint had no errors and the existing unused directive warning in CardList.tsx. The full browser run passed 108 of 109 tests. The sole failure also occurred on the unchanged base, as documented below.
- Used synthetic data to check duplicate names, late search and route responses, keyboard navigation, clearing a pin, swapping before Go, saved results during a service failure and manual Go after no matches. Reviewed Chromium at 320, 390 and 1280 pixels wide and a reduced 390 × 425 viewport. A public Chicago query returned two Photon results and allowed cross-origin reads. On-device keyboard behavior, live GPS and real trips remain unverified.
- [PR #101](https://github.com/nglenno18/sandwich_center/pull/101) supersedes the separate backlog proposal in #100. A late location banner could move the menu below the keyboard. The form now refits when the layout changes. The existing provider retry test uses a fixed midday clock so rush hour cannot filter out its mock stop. Both failures reproduced locally and all nine focused browser checks passed after the fixes under UTC. The production build and targeted lint passed. Merged in #101 at `a15e54b`. The live JavaScript and CSS matched the merged build byte for byte. GitHub passed all 222 unit tests and 109 browser tests.

### Separate map test follow-up

- [ ] Reconcile the existing Want to try pin-centering assertion with the map's asymmetric label padding. The test expects the pin within 20 px of the geometric center. After zooming, the pin was 30 px left and 18.4 px below it on both the unchanged base and this build at 390 × 844. The unchanged test failed in three of four isolated runs on the base. Map framing and that assertion remain unchanged.

## Detour whole-area search

- [x] Offer Along route and Whole area for a planned trip. Keep Along route as the default with its current minute presets and stretch filter.
- [x] Whole area searches the current visible map, including saved, want-to-try and new shops off the route. Show extra driving time for each. Allow unlimited time by default and an optional custom maximum.
- [x] Keep the route and existing results when switching scopes. Let the user explicitly search a moved map. Check loading, cancellation, errors, retries, phone layout and that neither panning nor changing the time limit repeats a search.

Owner approved visible map search with unrestricted minutes. Work started on `codex/detour-whole-area-1228` in the isolated `detour-whole-area` worktree from `claude/project-thread-jdphd0` at `a15e54b855057c460012d3579a8792012a12b060`. Integration and deployment of this feature need separate approval.

### Whole area verification

- Implementation `740665d3550be597f6bd9948ab0c79cdb7cf1bd2` updates App, MapView, mapMoves, Detour, the detour domain helpers, styles and their unit and browser coverage. The map is captured at search time. Saved and new shops get separate batches of 40, with Calculate more stops for later batches. Very wide views prompt for a closer zoom to keep discovery requests bounded.
- Max applies to total extra minutes, including the existing four-minute stop allowance. Driving minutes are shown separately. Changing Max filters already calculated results. New views reuse drive times on the same trip.
- Local production build and all 224 unit tests passed. Lint had no errors and the existing CardList.tsx unused directive warning. All seven focused browser checks passed, including an off-route detour above 30 minutes, returning to the route, explicit search after zoom, late responses, retries, additional batches and the zoom prompt. Reviewed 320, 390 and 1280 px Chromium layouts with synthetic shops and mocked routing and map data. Actual phone GPS, provider coverage and live trips remain unverified.
- [PR #102](https://github.com/nglenno18/sandwich_center/pull/102) is pending owner approval for integration and release. A separate drag test verified zero and 200-minute limits, clearing Max and searching the new view. The first branch run passed all 338 web tests. The parallel PR run missed the zoom warning once. The test now fits a trip wider than the search limit and checks both endpoints are in view. All five Whole area tests passed three times each locally after that change.

## Urgent pickup visibility
- [ ] Approved local build: preserve sandwich matches and flag venue type, optional quick pickup and time sorting in Near Me, Along route and Whole area. Verify map/list consistency and unknown times before release.
- [ ] Deferred: reported pickup times and verified order-ahead links.
