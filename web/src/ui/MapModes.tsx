export type MapMode = 'all' | 'wish' | 'new' | 'area';

const MODES: { mode: MapMode; label: string; key: string; testid: string }[] = [
  { mode: 'all', label: 'Visits', key: 'mode-key-visits', testid: 'mode-all' },
  { mode: 'wish', label: 'Want to try', key: 'mode-key-wish', testid: 'wish-toggle' },
  { mode: 'new', label: 'New', key: 'mode-key-new', testid: 'discover-toggle' },
  { mode: 'area', label: 'Areas', key: 'mode-key-area', testid: 'mode-area' },
];

/** One switch for what the home map shows, each mode with the pin style it uses as its key. */
export function MapModes({ mode, onChange }: { mode: MapMode; onChange: (m: MapMode) => void }) {
  return (
    <div class="map-modes" role="group" aria-label="What the map shows">
      {MODES.map((m) => (
        <button key={m.mode} type="button" class={m.mode === mode ? 'on' : undefined} aria-pressed={m.mode === mode} title={m.mode === 'new' ? 'Something new' : m.label}
          onClick={() => onChange(m.mode)} data-testid={m.testid}>
          <span class={`mode-key ${m.key}`} aria-hidden="true">{m.mode === 'new' ? '✦' : ''}</span>
          <span class="mode-label">{m.label}</span>
        </button>
      ))}
    </div>
  );
}
