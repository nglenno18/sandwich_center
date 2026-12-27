import type { ComponentChildren } from 'preact';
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
  /** Every sandwich he's logged, for Claude's rating on want-to-try shops. */
  all?: SandwichView[];
  /** Each sandwich's place in his overall ranking, shown beside its score. */
  ranks?: Map<string, number>;
  /** Shown right under the name, e.g. the detour this shop adds to a drive. */
  extra?: ComponentChildren;
}

/** The card shows a shop's best sandwiches up to this many; more than that gets a "View all" link to the shop page. */
export const CARD_MAX = 2;

/** Floating card over the map for the clicked pin: the shop and its best sandwiches there. */
export function ShopCard({ shop, views, onClose, class: extra, all, ranks, extra: info }: Props) {
  const closeBtn = useRef<HTMLButtonElement>(null);
  const sheet = useRef<HTMLDivElement>(null);

  // On wide screens the card floats over the map, just under its mode switch rather than covering it.
  useLayoutEffect(() => {
    const place = () => {
      const el = sheet.current;
      if (!el) return;
      const modes = window.innerWidth >= 900 ? document.querySelector('.map-modes')?.getBoundingClientRect() : undefined;
      el.style.top = modes ? `${modes.bottom + 10}px` : '';
      el.style.maxHeight = modes ? `${window.innerHeight - modes.bottom - 26}px` : '';
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, []);

  // Layout effect so Escape works the moment the card is on screen.
  useLayoutEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => { closeBtn.current?.focus({ preventScroll: true }); }, [shop.shop_id]);

  // Phones, home page: the card sits under the map, is only as tall as what's in it, and its bottom lines up
  // with the bottom of the screen. A tall card scrolls the page up just enough (never so far that the map's top
  // goes out of view); a shorter one after it scrolls the page back down; and when the page is all the way up and
  // the card is still short, the map grows to fill the room instead of the card, so the list stays out of sight.
  useLayoutEffect(() => {
    const el = sheet.current;
    if (!el || getComputedStyle(el).position === 'fixed') return;
    const mapBox = el.closest('.home')?.querySelector<HTMLElement>('.home-map');
    if (mapBox) mapBox.style.height = '';
    const viewH = window.visualViewport?.height ?? window.innerHeight;
    const header = Math.max(0, document.querySelector('.topbar')?.getBoundingClientRect().bottom ?? 0);
    let r = el.getBoundingClientRect();
    const need = r.bottom + 8 - viewH;
    const by = need > 0 ? Math.min(need, Math.max(r.top - (header + 160), 0)) : Math.max(need, -window.scrollY);
    if (by) {
      window.scrollBy({ top: by, behavior: 'instant' as ScrollBehavior });
      r = el.getBoundingClientRect();
    }
    const room = viewH - 8 - r.bottom;
    if (mapBox && room > 1) mapBox.style.height = `${mapBox.getBoundingClientRect().height + room}px`;
    return () => { if (mapBox) mapBox.style.height = ''; };
  }, [shop.shop_id]);

  const wishlist = shop.status === 'wishlist';
  const sub = [shop.geography, shop.chain === 'chain' ? 'Chain' : 'Local', wishlist ? 'Want to try' : ''].filter(Boolean).join(' · ');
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
      {info}
      {/* Kept short so the whole card fits on a phone screen with the map's dot still in view. */}
      <div class="shop-card-addr">
        <a href={href({ name: 'shop', id: shop.shop_id })} data-testid="shop-card-page">Shop page →</a>
        {shop.address && <> · <a href={directionsUrl(shop)} target="_blank" rel="noopener">{shop.address}</a></>}
      </div>
      {wishlist && shop.wishlist_note && <p class="shop-card-wish">{shop.wishlist_note}</p>}
      {wishlist && all && <div class="shop-card-guess"><GuessBadge p={predictShopScore(shop, all)} name={shop.name} label /></div>}
      {views.length > 0 && (
        <>
          <div class="shop-card-count muted">{views.length} sandwich{views.length === 1 ? '' : 'es'}</div>
          <ul class="shop-card-list">
            {(ranks ? [...views].sort((a, b) => (ranks.get(a.sandwich.sandwich_id) ?? Infinity) - (ranks.get(b.sandwich.sandwich_id) ?? Infinity)) : views).slice(0, CARD_MAX).map((v) => {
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
                    {ranks?.has(v.sandwich.sandwich_id) && (
                      <span class="shop-item-rank" data-testid="shop-item-rank" title={`#${ranks.get(v.sandwich.sandwich_id)} of ${ranks.size} in your ranking`}>
                        #{ranks.get(v.sandwich.sandwich_id)}<small>of {ranks.size}</small>
                      </span>
                    )}
                    <ScoreBadge score={v.score} draft={v.latest?.score_status === 'draft'} />
                  </a>
                </li>
              );
            })}
          </ul>
          {views.length > CARD_MAX && (
            <a class="shop-card-all" href={href({ name: 'shop', id: shop.shop_id })} data-testid="shop-card-all">View all {views.length} →</a>
          )}
        </>
      )}
    </div>
  );
}
