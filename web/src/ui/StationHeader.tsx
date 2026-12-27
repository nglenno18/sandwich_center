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
      <a class="station-logo" href={href({ name: 'home' })}>Sandwich Station</a>
      <div ref={wrapper} class="station-wrap">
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
