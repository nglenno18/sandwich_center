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

- [ ] Improve the **Start** and **End** searches so a user can find the intended place at either end of the trip. The owner reported difficulty with both fields. Collect a representative search and the expected match to distinguish missing results, incorrect matches, delays and difficulty choosing a location.
- Current behavior in `web/src/ui/Detour.tsx` and `web/src/data/route.ts` is to try a saved shop by exact name or prefix on Go, then request a single map result with a Chicago-area preference. There is no list of alternatives.
- Consider showing several matches with street and town so the user can distinguish branches with the same name. This is a proposal pending feedback.
- Retest both fields with ambiguous business names and street addresses. Preserve My location, Swap, the previous trip on an invalid edit, progressive results and fast reopening from #99.

Backlog only. Captured in the `detour-search-feedback` worktree on `codex/detour-search-feedback-1228` from `claude/project-thread-jdphd0` at `cf56e8dfc0e8f6d1856b92cf69b20ae32104c918`. Search changes await scope approval.
