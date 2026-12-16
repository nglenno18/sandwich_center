import { useEffect, useMemo, useState } from 'preact/hooks';
import type { AreaGeometry } from '../domain/area';
import { computeStats } from '../domain/stats';
import type { LatLng, SandwichView, Shop } from '../domain/types';
import { fetchAreaBoundary } from './osm';

export interface AreaShape {
  name: string;
  geometry: AreaGeometry;
  approximate: boolean;
  avg: number;
  count: number;
}

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Outlines for every area he has eaten in, with each area's average score, for shading the home map.
 * Loads only while enabled. City neighborhoods come from the bundled outlines at once; suburbs ask
 * Nominatim one at a time (its policy allows one request a second), and every answer is cached for a week.
 */
export function useAreaShapes(enabled: boolean, shops: Shop[], views: SandwichView[]): AreaShape[] {
  const [shapes, setShapes] = useState<AreaShape[]>([]);
  const areas = useMemo(() => {
    const byArea = computeStats(views).byGeography.filter((r) => r.label !== 'Unknown');
    return byArea.map((r) => {
      const here = shops.filter((s) => s.status === 'visited' && s.geography === r.label);
      const points: LatLng[] = here.filter((s) => s.lat != null && s.lng != null).map((s) => ({ lat: s.lat!, lng: s.lng! }));
      return { ...r, points, areaType: here.find((s) => s.area_type)?.area_type ?? 'chicago' as Shop['area_type'] };
    }).filter((a) => a.points.length);
  }, [shops, views]);

  useEffect(() => {
    if (!enabled) return;
    let live = true;
    (async () => {
      const out: AreaShape[] = [];
      for (const a of areas) {
        const b = await fetchAreaBoundary(a.label, a.areaType, a.points);
        if (!live) return;
        out.push({ name: a.label, geometry: b.geometry, approximate: b.approximate, avg: a.avg, count: a.count });
        setShapes([...out]);
        if (a.areaType === 'suburb') await pause(1100);
      }
    })();
    return () => { live = false; };
  }, [enabled, areas]);

  return enabled ? shapes : [];
}
