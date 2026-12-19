import type { SandwichView, Shop } from '../domain/types';

export const APP_NAME = 'Sandwich Station';
export const BYLINE = "Where's your next stop?";

/** How the byline is written: in Sharpie under the name, in small print under the name, or in Sharpie on the tape. */
export const BYLINE_STYLE: 'marker' | 'print' | 'tape' = 'marker';

/** Small fixed wobbles so each letter sits a little off the line, like a quick hand with a marker. */
const WOBBLE = [-3, 2, -1, 3, -2, 1, -3, 2, 0, -2, 3, -1, 2, -3, 1, -2];
function Scrawl({ text, class: cls }: { text: string; class: string }) {
  let n = 0;
  return (
    <span class={cls} aria-label={text}>
      {text.split(' ').map((word, w) => (
        <span key={w} class="scrawl-word" aria-hidden="true">
          {[...word].map((ch) => {
            const k = WOBBLE[n++ % WOBBLE.length];
            return <span key={n} style={{ transform: `translateY(${k * 0.4}px) rotate(${k * 0.9}deg)` }}>{ch}</span>;
          })}
        </span>
      ))}
    </span>
  );
}

/** The home page's header: a sheet of white sub paper laid across the top of the page, slanting down to a square corner
 *  near the right edge, taped to the page below, with the name written on it in Sharpie. */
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
    <header class={`home-header byline-${BYLINE_STYLE}`} data-testid="home-header">
      {/* Roughens the marker's edges so the ink looks like it bled into the paper. */}
      <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true" focusable="false">
        <filter id="sharpie" x="-5%" y="-10%" width="110%" height="120%">
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="4" result="n" />
          <feDisplacementMap in="SourceGraphic" in2="n" scale="2.2" />
        </filter>
      </svg>
      <div class="home-sheet">
        <div class="home-sheet-inner">
          <h1 class="home-title"><Scrawl text={APP_NAME} class="home-name" /></h1>
          <div class="home-sub">
          <p class="home-byline"><Scrawl text={BYLINE} class="home-byline-marker" /><span class="home-byline-print">{BYLINE}</span></p>
          <p class="home-tally">{tally.map((t, i) => <span key={t} class={`home-tally-${i}`}>{t}</span>)}</p>
          </div>
        </div>
      </div>
      <span class="home-tape" aria-hidden="true"><Scrawl text={BYLINE} class="home-tape-text" /></span>
    </header>
  );
}
