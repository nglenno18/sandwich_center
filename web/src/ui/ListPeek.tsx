import { useEffect, useState } from 'preact/hooks';

/**
 * Phones: the map fills the screen, so a first-time visitor may not know the list is underneath. A chip at the
 * bottom of the map says what's below and scrolls to it; it goes away once they scroll.
 */
export function ListPeek({ label }: { label: string }) {
  const [atTop, setAtTop] = useState(() => typeof window === 'undefined' || window.scrollY < 24);
  useEffect(() => {
    const on = () => setAtTop(window.scrollY < 24);
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  if (!atTop) return null;
  const go = () => {
    const list = document.querySelector('.home-list');
    if (!list) return;
    // Bring the top of the list up to just under the header, sliding over the map.
    window.scrollTo({ top: window.scrollY + list.getBoundingClientRect().top - 56, behavior: 'smooth' });
  };
  return (
    <button type="button" class="list-peek" onClick={go} data-testid="list-peek">
      {label} <span class="list-peek-arrow" aria-hidden="true">↓</span>
    </button>
  );
}
