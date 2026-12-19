import { useEffect, useState } from 'preact/hooks';
import { cancelSave, useSaveLock } from '../data/saveLock';

/**
 * Over the whole app while a save runs: taps can't reach links, tabs or other visits, and a notice says
 * it's still saving. Trying to leave (Back) makes the notice shake and say so.
 */
export function SavingNotice() {
  const { saving, nudges } = useSaveLock();
  const [shake, setShake] = useState(false);
  const [blocked, setBlocked] = useState(false);
  useEffect(() => {
    if (!nudges || !saving) return;
    setBlocked(true);
    setShake(true);
    const t = setTimeout(() => setShake(false), 450);
    return () => clearTimeout(t);
  }, [nudges]);
  useEffect(() => { if (!saving) setBlocked(false); }, [saving]);
  if (!saving) return null;
  return (
    <div class="saving-veil" data-testid="saving-notice" onClick={() => { setBlocked(true); setShake(true); setTimeout(() => setShake(false), 450); }}>
      <div class={`saving-card${shake ? ' saving-shake' : ''}`} role="status" aria-live="assertive">
        <span class="spinner" aria-hidden="true" />
        <span class="saving-text">
          <strong>{blocked ? 'Still saving…' : 'Saving…'}</strong>
          <small>{blocked ? 'Hang on, you can leave as soon as it’s done.' : 'Stay on this page until it’s done.'}</small>
        </span>
        <button type="button" class="saving-cancel" data-testid="cancel-save" onClick={(e) => { e.stopPropagation(); cancelSave(); }}>Cancel</button>
      </div>
    </div>
  );
}
