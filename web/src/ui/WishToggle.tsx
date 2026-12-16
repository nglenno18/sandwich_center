/** Map overlay button that shows or hides the "want to try" shops (hollow pins). */
export function WishToggle({ on, onChange }: { on: boolean; onChange: (on: boolean) => void }) {
  return (
    <button type="button" class={`map-toggle${on ? ' map-toggle-on' : ''}`} aria-pressed={on}
      onClick={() => onChange(!on)} data-testid="wish-toggle">
      <span class="map-toggle-dot" aria-hidden="true" />Want to try
    </button>
  );
}
