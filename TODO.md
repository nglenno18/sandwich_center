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
