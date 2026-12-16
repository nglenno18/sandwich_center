import type { Group } from '../domain/logic';
import { shopDistance } from '../domain/logic';
import type { LatLng, SandwichView } from '../domain/types';
import { formatDate, formatKm, photoUrl } from './format';
import { href } from './route';
import { ScoreBadge } from './ScoreBadge';

export function Card({ v, me, highlighted }: { v: SandwichView; me: LatLng | null; highlighted: boolean }) {
  const s = v.sandwich;
  const photo = [...v.visits].reverse().find((x) => x.photo_id)?.photo_id ?? '';
  const km = shopDistance(v.shop, me);
  const tags = [s.bread, s.meat, s.shape, s.prep].filter(Boolean);
  return (
    <a class={`card${highlighted ? ' card-highlight' : ''}`} href={href({ name: 'sandwich', id: s.sandwich_id })}
      data-shop={v.shop?.shop_id ?? ''} data-testid="card">
      <div class="card-photo">
        {photo ? <img src={photoUrl(photo, 400)} alt={s.name} loading="lazy" /> : <div class="no-photo" aria-hidden="true">🥪</div>}
      </div>
      <div class="card-body">
        <div class="card-top">
          <div>
            <div class="card-title">{s.homemade ? 'Homemade' : v.shop?.name}</div>
            <div class="card-sandwich">{s.name}</div>
            <div class="card-shop">{[v.shop?.geography, km != null ? formatKm(km) : ''].filter(Boolean).join(' · ')}</div>
          </div>
          <ScoreBadge score={v.score} draft={v.latest?.score_status === 'draft'} />
        </div>
        <div class="tags">{tags.map((t) => <span class="tag" key={t}>{t}</span>)}</div>
        <div class="card-meta">{formatDate(v.date)}{v.visits.length > 1 ? ` · ${v.visits.length} visits` : ''}{v.shop?.chain === 'chain' ? ' · Chain' : ''}</div>
      </div>
    </a>
  );
}

export function CardList({ groups, me, selectedShop }: { groups: Group[]; me: LatLng | null; selectedShop: string | null }) {
  if (!groups.length || groups.every((g) => !g.items.length)) {
    return <p class="empty">No sandwiches match these filters.</p>;
  }
  return (
    <div class="cards">
      {groups.map((g) => (
        <section key={g.label} class="group">
          {groups.length > 1 && <h2 class="group-title">{g.label} <span class="muted">{g.items.length}</span></h2>}
          {g.items.map((v) => <Card key={v.sandwich.sandwich_id} v={v} me={me} highlighted={v.shop?.shop_id === selectedShop} />)}
        </section>
      ))}
    </div>
  );
}
