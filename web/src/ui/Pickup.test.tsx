import { render, fireEvent } from '@testing-library/preact';
import { expect, test, vi } from 'vitest';
import { DiscoverPanel } from './Discover';
import { pickupNode } from './Pickup';
import { fromGoogle, mergeFound, parseOverpass } from '../domain/area';

test('mixed sources keep one warning in the list and show the detour total in the popup', () => {
  const base = { lat: 41, lng: -87, name: 'Sample Sandwich Shop' };
  const osm = parseOverpass({ elements: [{ type: 'node', id: 1, ...base, lon: -87, tags: { name: base.name, shop: 'deli' } }] });
  const google = fromGoogle([{ ...base, id: 'b', type: 'bar', types: ['bar','sandwich_shop'], address: '', label: '' }]);
  const places = mergeFound(osm, google);
  expect(places).toHaveLength(1);
  expect(pickupNode(places[0], 8).textContent).toContain('+23–38 min total');
  const toggle = vi.fn();
  const screen = render(<DiscoverPanel me={base} locating={false} onLocate={vi.fn()} miles={2}
    setMiles={vi.fn()} load="done" error="" retry={vi.fn()} saved={[]} views={[]} focusId={null}
    setFocus={vi.fn()} canEdit={false} onShop={vi.fn()} onClose={vi.fn()} toggleQuick={toggle}
    places={[{ ...places[0], km: 1 }, { ...osm[0], id: 'd', name: 'Sample Deli', km: 2 }]} />);
  expect(screen.getAllByTestId('discover-item')).toHaveLength(2);
  expect(screen.getAllByTestId('discover-item')[0].textContent).toContain('Longer wait possible');
  fireEvent.change(screen.getByTestId('new-sort'), { target: { value: 'pickup' } });
  expect(screen.getAllByTestId('discover-item')[0].textContent).toContain('Sample Deli');
  fireEvent.click(screen.getByText('Quick pickup'));
  expect(toggle).toHaveBeenCalledOnce();
});
