import type { SandwichView, Shop } from '../domain/types';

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
    <header class="home-header" data-testid="home-header">
      <div class="home-header-inner">
        <h1 class="home-title">Chicagoland <span>Sandwich Log</span></h1>
        <p class="home-tally">{tally.map((t, i) => <span key={t} class={`home-tally-${i}`}>{t}</span>)}</p>
      </div>
      <div class="home-stripe" aria-hidden="true"><span /><span /><span /><span /></div>
    </header>
  );
}
