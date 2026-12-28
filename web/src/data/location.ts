import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import type { LatLng } from '../domain/types';

const MAX_AGE_MS = 60_000;
type Intent = 'startup' | 'map' | 'distance';

/** One browser request for the blue dot, Near me and the start of a trip. Nothing is written to storage. */
export function useLocation(onDistance: () => void) {
  const [me, setMe] = useState<LatLng | null>(null);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState('');
  const last = useRef<{ point: LatLng; at: number } | null>(null);
  const pending = useRef<Intent | null>(null);
  const permission = useRef<PermissionStatus | null>(null);

  const locate = useCallback((intent: Intent) => {
    if (intent === 'startup' && (last.current || pending.current)) return;
    if (!navigator.geolocation) {
      if (intent !== 'startup') setError('Location is not available in this browser.');
      return;
    }
    setError('');
    const fix = last.current;
    if (intent === 'distance' && fix && permission.current?.state === 'granted'
      && Date.now() >= fix.at && Date.now() - fix.at < MAX_AGE_MS) {
      setMe({ ...fix.point }); // A new object also tells the map to recenter.
      onDistance();
      return;
    }

    if (intent !== 'startup') setLocating(true);
    if (pending.current) {
      // A tap while the quiet lookup is running makes that lookup explicit.
      if (pending.current !== 'distance') pending.current = intent;
      return;
    }
    pending.current = intent;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const point = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        last.current = { point, at: pos.timestamp };
        setMe(point);
        if (pending.current === 'distance') onDistance();
        pending.current = null;
        setLocating(false);
      },
      () => {
        if (pending.current !== 'startup') setError('Could not get your location.');
        pending.current = null;
        setLocating(false);
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: intent === 'map' ? 0 : MAX_AGE_MS },
    );
  }, [onDistance]);

  useEffect(() => {
    if (!navigator.geolocation) return;
    if (!navigator.permissions?.query) { locate('startup'); return; }
    let live = true;
    navigator.permissions.query({ name: 'geolocation' }).then((status) => {
      if (!live) return;
      permission.current = status;
      if (status.state !== 'denied') locate('startup');
    }, () => { if (live) locate('startup'); });
    return () => { live = false; };
  }, [locate]);

  return {
    me, locating, error,
    cancelNearMe: () => {
      if (pending.current === 'distance') {
        pending.current = 'startup';
        setLocating(false);
      }
    },
    nearMe: useCallback(() => locate('distance'), [locate]),
    locateOnMap: useCallback(() => locate('map'), [locate]),
  };
}
