# Sandwich Station backlog

## Sandwich wrapper header

- [x] Use the closed and unrolled artwork as the responsive app header. Keep the script logo, marker writing, pointed paper and tape peeking down and right from behind the lower right edge, matching the width of the closed strip.
- [x] Roll the wrapper back up when a link is selected or the user taps elsewhere, including blank parchment. Remove the written close instruction.
- [x] Connect Sandwiches, Stats, Profile and New order. Keep signed-in Review accessible and preserve sign-in and editing rules.
- [x] Check phone and desktop navigation, keyboard and reduced motion, map/list placement and offline use.

Work started on `codex/sandwich-wrapper-header-1227` in a separate `sandwich` checkout from `claude/project-thread-jdphd0` at `d29b46b3ce643441e755a0d7d0a9261e77db6b93`. Integration and deployment are pending.

### Implementation and verification

- Implementation commit `2630f9497d929584badfbf25d68c9f4c82331d47` adds StationHeader, the local WebP artwork and responsive styles. App, AccountMenu, Welcome and ListPeek use the new navigation and header height. New order opens the existing visit form. Profile includes Review for signed-in editors.
- The production web build passed. All 205 Vitest tests and 87 Chromium tests passed, including header, browse, owner and offline checks. Lint reported one pre-existing unused directive in CardList.tsx and no errors.
- Reviewed both menu states at 320, 390, 700 and 1366 pixels wide. The tests use sample data and simulated sessions. Live Google sign-in and physical phones remain unverified.
- The next step is owner review of this branch's pull request. Merge and deployment require separate approval.
