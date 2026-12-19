import type { SandwichView, Shop } from '../domain/types';

/** Which color scheme the header wears; each is a `home-header-<look>` block in styles.css. */
export const HEADER_LOOK = 'torn';

/** The home page's title band: the log's name, a one-line tally, and a stripe in the app's sandwich colors. */
export function HomeHeader({ views, shops }: { views: SandwichView[]; shops: Shop[] }) {
  const sandwiches = views.filter((v) => !v.sandwich.homemade).length;
  const visited = shops.filter((s) => s.status !== 'wishlist').length;
  const wish = shops.length - visited;
  const tally = [
    `${sandwiches} sandwich${sandwiches === 1 ? '' : 'es'}`,
    `${visited} shop${visited === 1 ? '' : 's'}`,
    wish ? `${wish} to try` : '',
  ].filter(Boolean);
  return (
    <header class={`home-header home-header-${HEADER_LOOK}`} data-testid="home-header">
      <div class="home-paper"><div class="home-header-inner">
        <h1 class="home-title"><span class="home-title-icon" aria-hidden="true">🥪</span> Sandwich <span>Center</span></h1>
        <p class="home-tally">{tally.map((t, i) => <span key={t} class={`home-tally-${i}`}>{t}</span>)}</p>
      </div></div>
      <span class="home-tape" aria-hidden="true" />
      <div class="home-stripe" aria-hidden="true"><span /><span /><span /><span /></div>
    </header>
  );
}
