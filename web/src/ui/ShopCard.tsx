import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import type { Shop, SandwichView } from '../domain/types';
import { directionsUrl, formatDate, photoUrl, pinColor, WISH_YELLOW } from './format';
import { mapPins } from '../domain/logic';
import { predictShopScore } from '../domain/predict';
import { GuessBadge } from './RatingInfo';
import { href } from './route';
import { ScoreBadge } from './ScoreBadge';

/** Sandwiches from one shop, best score first, unscored last. */
export function shopSandwiches(views: SandwichView[], shopId: string): SandwichView[] {
  return views
    .filter((v) => v.shop?.shop_id === shopId)
    .sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || a.sandwich.name.localeCompare(b.sandwich.name));
}

interface Props {
  shop: Shop;
  views: SandwichView[]; // every sandwich from this shop, unfiltered
  onClose: () => void;
  /** Extra class, e.g. to pin the phone sheet right under the home map. */
  class?: string;
  /** On phones, start the sheet where this element's top is on screen, so nothing under it peeks out. */
  coverFrom?: string;
  /** Every sandwich he's logged, for Claude's rating on want-to-try shops. */
  all?: SandwichView[];
}

/** Floating card over the map for the clicked pin: the shop and every sandwich had there. */
export function ShopCard({ shop, views, onClose, class: extra, coverFrom, all }: Props) {
  const closeBtn = useRef<HTMLButtonElement>(null);
  const sheet = useRef<HTMLDivElement>(null);

  // The home list scrolls up over the map, so the sheet follows the list's top edge while it's open.
  useLayoutEffect(() => {
    const place = () => {
      const el = sheet.current;
      const anchor = coverFrom ? document.querySelector(coverFrom) : null;
      if (!el) return;
      if (window.innerWidth >= 900) {
        // On wide screens, sit just under the map's mode switch instead of covering it.
        const modes = document.querySelector('.map-modes')?.getBoundingClientRect();
        el.style.top = modes ? `${modes.bottom + 10}px` : '';
        el.style.maxHeight = modes ? `${window.innerHeight - modes.bottom - 26}px` : '';
        return;
      }
      el.style.maxHeight = '';
      if (!anchor) { el.style.top = ''; return; }
      const header = document.querySelector('.topbar')?.getBoundingClientRect().bottom ?? 0;
      el.style.top = `${Math.max(anchor.getBoundingClientRect().top, header + 120)}px`;
    };
    place();
    window.addEventListener('scroll', place, { passive: true });
    window.addEventListener('resize', place);
    return () => { window.removeEventListener('scroll', place); window.removeEventListener('resize', place); };
  }, [coverFrom]);

  // Layout effect so Escape works the moment the card is on screen.
  useLayoutEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => { closeBtn.current?.focus({ preventScroll: true }); }, [shop.shop_id]);

  const sub = [shop.geography, shop.chain === 'chain' ? 'Chain' : 'Local'].filter(Boolean).join(' · ');
  const wishlist = shop.status === 'wishlist';
  // The card wears its pin's color, so it reads as that dot's listing and not part of the page.
  const tone = wishlist ? WISH_YELLOW : pinColor(mapPins([shop], views)[0]?.bestScore ?? null);

  return (
    <div ref={sheet} class={`shop-card${extra ? ` ${extra}` : ''}${wishlist ? ' shop-card-wishlist' : ''}`} style={{ '--tone': tone }} role="dialog" aria-label={shop.name} data-testid="shop-card">
      <header class="shop-card-head">
        <div>
          <h2 class="shop-card-title"><a href={href({ name: 'shop', id: shop.shop_id })}>{shop.name}</a></h2>
          <div class="muted shop-card-sub">{sub}</div>
        </div>
        <button ref={closeBtn} type="button" class="shop-card-close" aria-label="Close" onClick={onClose}>×</button>
      </header>
      <div class="shop-card-addr"><a href={href({ name: 'shop', id: shop.shop_id })} data-testid="shop-card-page">Shop page →</a></div>
      {shop.address && <div class="shop-card-addr"><a href={directionsUrl(shop)} target="_blank" rel="noopener">{shop.address}</a></div>}
      {wishlist && (
        <p class="shop-card-wish"><span class="tag">Want to try</span>{shop.wishlist_note ? ` ${shop.wishlist_note}` : ''}</p>
      )}
      {wishlist && all && <div class="shop-card-guess"><GuessBadge p={predictShopScore(shop, all)} name={shop.name} label /></div>}
      {views.length > 0 && (
        <>
          <div class="shop-card-count muted">{views.length} sandwich{views.length === 1 ? '' : 'es'}</div>
          <ul class="shop-card-list">
            {views.map((v) => {
              const photo = [...v.visits].reverse().find((x) => x.photo_id)?.photo_id ?? '';
              const meta = [v.sandwich.bread, v.sandwich.meat].filter(Boolean).join(' · ');
              return (
                <li key={v.sandwich.sandwich_id}>
                  <a class="shop-item" href={href({ name: 'sandwich', id: v.sandwich.sandwich_id })} data-testid="shop-item">
                    <span class="shop-item-photo">
                      {photo ? <img src={photoUrl(photo, 160)} alt="" loading="lazy" /> : <span aria-hidden="true">🥪</span>}
                    </span>
                    <span class="shop-item-body">
                      <span class="shop-item-name">{v.sandwich.name}</span>
                      <span class="shop-item-meta">{meta}{meta ? ' · ' : ''}{formatDate(v.date)}{v.visits.length > 1 ? ` · ${v.visits.length} visits` : ''}</span>
                    </span>
                    <ScoreBadge score={v.score} draft={v.latest?.score_status === 'draft'} />
                  </a>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}
