export type MapMode = 'all' | 'wish' | 'new';

const MODES: { mode: MapMode; label: string; key: string; testid: string }[] = [
  { mode: 'all', label: 'My visits', key: 'mode-key-visits', testid: 'mode-all' },
  { mode: 'wish', label: 'Want to try', key: 'mode-key-wish', testid: 'wish-toggle' },
  { mode: 'new', label: 'Something new', key: 'mode-key-new', testid: 'discover-toggle' },
];

/** One switch for what the home map shows, each mode with the pin style it uses as its key. */
export function MapModes({ mode, onChange }: { mode: MapMode; onChange: (m: MapMode) => void }) {
  return (
    <div class="map-modes" role="group" aria-label="What the map shows">
      {MODES.map((m) => (
        <button key={m.mode} type="button" class={m.mode === mode ? 'on' : undefined} aria-pressed={m.mode === mode}
          onClick={() => onChange(m.mode)} data-testid={m.testid}>
          <span class={`mode-key ${m.key}`} aria-hidden="true">{m.mode === 'new' ? '✦' : ''}</span>{m.label}
        </button>
      ))}
    </div>
  );
}
