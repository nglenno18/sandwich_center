import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { Auth } from '../data/auth';
import { OWNER_NAME } from './DemoBanner';

export const WELCOME_KEY = 'sandwich-log:welcome:seen';
const local = (): Storage | undefined => (typeof localStorage === 'undefined' ? undefined : localStorage);

const FEATURES: [string, string, string][] = [
  ['📝', 'Log your sandwiches', 'Shop, bread, meat, a photo and notes, right from your phone.'],
  ['🏆', 'Rate and rank them', 'Score each one, then drag the list into your own best-to-worst order.'],
  ['🗺️', 'Find new shops on the map', 'See local delis near you that you haven\'t tried and save them for later.'],
];

/** First visit, not signed in: what the app does, that the sandwiches behind it are a demo, and where to sign in later. */
export function Welcome({ auth }: { auth: Auth }) {
  const [seen, setSeen] = useState(() => local()?.getItem(WELCOME_KEY) === '1');
  const look = useRef<HTMLButtonElement>(null);
  const show = !seen && auth.status === 'signed-out';
  const close = () => { local()?.setItem(WELCOME_KEY, '1'); setSeen(true); };
  useLayoutEffect(() => {
    if (!show) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [show]);
  useEffect(() => { if (show) look.current?.focus({ preventScroll: true }); }, [show]);
  if (!show) return null;
  return (
    <div class="popup-backdrop" onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div class="popup welcome" role="dialog" aria-modal="true" aria-label="Welcome to Sandwich Station" data-testid="welcome">
        <h2>🥪 Welcome to Sandwich Station</h2>
        <p class="welcome-byline">Where's your next stop?</p>
        <p class="small">Keep a log of every sandwich you eat and figure out where the best ones are.</p>
        <ul class="welcome-list">
          {FEATURES.map(([icon, title, text]) => (
            <li key={title}><span class="welcome-icon" aria-hidden="true">{icon}</span><div><strong>{title}</strong><div class="small muted">{text}</div></div></li>
          ))}
        </ul>
        <p class="welcome-demo small">
          <strong>The sandwiches behind this are sample data:</strong> {OWNER_NAME}'s real Chicagoland log, so you can try everything first.
        </p>
        <p class="small">
          When you're ready to start your own Sandwich Station, sign in with your Google account from the note at the top
          or choose Profile in the sandwich menu.
        </p>
        <button ref={look} type="button" class="button welcome-look" onClick={close}>See the sample sandwiches</button>
      </div>
    </div>
  );
}
