import { useCallback, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { Auth } from '../data/auth';
import { AccountMenu } from './AccountMenu';
import { href, type Route } from './route';
import './StationHeader.css';

export function StationHeader({ route, auth }: { route: Route; auth: Auth }) {
  const [panel, setPanel] = useState<'menu' | 'profile' | null>(null);
  const open = panel === 'menu';
  const wrapper = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => {
    setPanel(null);
    toggle.current?.focus({ preventScroll: true });
  }, []);
  const showProfile = () => {
    // Return focus to the sandwich when the dialog closes, since Profile will be hidden.
    toggle.current?.focus({ preventScroll: true });
    setPanel('profile');
  };

  useLayoutEffect(() => {
    if (!panel) return;
    const reset = () => setPanel(null);
    const outside = (event: Event) => {
      if (panel === 'menu' && !wrapper.current?.contains(event.target as Node)) reset();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      // Leave a selected map pin and its shop card in place.
      event.stopPropagation();
      close();
    };
    window.addEventListener('keydown', escape, true);
    window.addEventListener('hashchange', reset);
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('focusin', outside);
    return () => {
      window.removeEventListener('keydown', escape, true);
      window.removeEventListener('hashchange', reset);
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('focusin', outside);
    };
  }, [panel, close]);

  const home = route.name === 'home' || route.name === 'shop' || route.name === 'sandwich';
  const stats = route.name === 'stats' || route.name === 'drill' || route.name === 'areas';
  return (
    <header class="topbar">
      {/* The script and red underline share the artwork's pale background. Use the
          ink's low green channel for opacity so the original colors stay intact. */}
      <svg width="0" height="0" aria-hidden="true" style={{ position: 'absolute' }}>
        <filter id="station-ink" color-interpolation-filters="sRGB">
          <feColorMatrix values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 -1.25 0 1.1 0" />
        </filter>
      </svg>
      <a class="station-logo" href={href({ name: 'home' })}>Sandwich Station</a>
      <div ref={wrapper} class="station-wrap">
        {/* The dismissing tap shouldn't also select a card or change a map pin. */}
        {open && <div aria-hidden="true" class="station-dismiss" onClick={close} />}
        <button type="button" class="station-toggle" ref={toggle} aria-expanded={open}
          aria-controls="station-sections" onClick={() => setPanel(open ? null : 'menu')}>
          {open ? 'Close menu' : 'Click for menu'}
        </button>
        <nav id="station-sections" class="station-paper" aria-label="Sections" inert={!open}
          onClick={(e) => { if (!(e.target as Element).closest('a,button')) close(); }}>
          <div class="station-options">
            <a href={href({ name: 'home' })} aria-current={home ? 'page' : undefined} onClick={close}>Sandwiches</a>
            <a href={href({ name: 'stats' })} aria-current={stats ? 'page' : undefined} onClick={close}>Stats</a>
            <button type="button" aria-haspopup="dialog" onClick={showProfile}>Profile</button>
            <a href={href({ name: 'add' })} aria-current={route.name === 'add' ? 'page' : undefined} onClick={close}>New order</a>
          </div>
        </nav>
        {panel === 'profile' && <AccountMenu auth={auth} onClose={close} />}
      </div>
    </header>
  );
}
