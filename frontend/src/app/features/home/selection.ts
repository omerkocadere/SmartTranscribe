import { signal } from '@angular/core';

export type SelectionState = 'none' | 'some' | 'all';

/** The recordings ticked in the list, by id: a refresh, a filter or a sort change does not disturb it. */
export class Selection {
  private readonly selected = signal<ReadonlySet<string>>(new Set());
  /** The id of the last plain click: where a Shift+click starts its range. */
  private anchor: string | null = null;

  readonly ids = this.selected.asReadonly();

  /** With `range`, everything between the last clicked id and this one (in `ordered`) takes the state this click gives `id`. */
  toggle(id: string, opts?: { range: boolean; ordered: string[] }): void {
    const on = !this.selected().has(id);
    const from = opts?.range && this.anchor !== null ? opts.ordered.indexOf(this.anchor) : -1;
    const to = opts ? opts.ordered.indexOf(id) : -1;
    const targets = from >= 0 && to >= 0 ? opts!.ordered.slice(Math.min(from, to), Math.max(from, to) + 1) : [id];
    this.setAll(targets, on);
    this.anchor = id;
  }

  setAll(ids: string[], on: boolean): void {
    this.selected.update((current) => {
      const next = new Set(current);
      for (const id of ids) (on ? next.add(id) : next.delete(id));
      return next;
    });
  }

  clear(): void {
    this.anchor = null;
    this.selected.set(new Set());
  }

  /** Drops the ids that are not in the list any more (deleted elsewhere). The set is left as it is when nothing is dropped. */
  retain(existing: string[]): void {
    const keep = new Set(existing);
    this.selected.update((current) => {
      const next = new Set([...current].filter((id) => keep.has(id)));
      return next.size === current.size ? current : next;
    });
  }

  /** Of the ids on screen, how many are selected. */
  state(visible: string[]): SelectionState {
    const selected = this.selected();
    const count = visible.filter((id) => selected.has(id)).length;
    return count === 0 ? 'none' : count === visible.length ? 'all' : 'some';
  }
}
