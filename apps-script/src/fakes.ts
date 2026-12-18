import type { Cell } from './rows';
import type { Table } from './store';
import type { TabName } from './schema';

export class FakeTable implements Table {
  constructor(public values: Cell[][] = []) {}
  read() {
    return this.values.map((r) => [...r]);
  }
  write(values: Cell[][]) {
    this.values = values.map((r) => [...r]);
  }
}

export function fakeTables(): Record<TabName, FakeTable> {
  return { Shops: new FakeTable(), Sandwiches: new FakeTable(), Visits: new FakeTable(), Lists: new FakeTable(), History: new FakeTable(), Chains: new FakeTable() };
}
