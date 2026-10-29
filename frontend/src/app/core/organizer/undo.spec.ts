import { TestBed } from '@angular/core/testing';
import { UndoService } from './undo';

describe('UndoService', () => {
  let undo: UndoService;

  beforeEach(() => {
    vi.useFakeTimers();
    undo = TestBed.inject(UndoService);
  });

  afterEach(() => vi.useRealTimers());

  it('has nothing on offer at first', () => {
    expect(undo.current()).toBeNull();
  });

  it('shows the offered message, and drops it after 8 seconds', () => {
    undo.offer('1 kayıtta renk kaldırıldı', async () => undefined);
    expect(undo.current()).toEqual({ message: '1 kayıtta renk kaldırıldı' });

    vi.advanceTimersByTime(7999);
    expect(undo.current()).not.toBeNull();
    vi.advanceTimersByTime(1);
    expect(undo.current()).toBeNull();
  });

  it('replaces the previous offer, and restarts the clock', () => {
    const first = vi.fn(async () => undefined);
    const second = vi.fn(async () => undefined);
    undo.offer('ilk', first);
    vi.advanceTimersByTime(5000);
    undo.offer('ikinci', second);

    vi.advanceTimersByTime(5000);
    expect(undo.current()).toEqual({ message: 'ikinci' });

    void undo.undo();
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('runs the undo function once and closes', async () => {
    const run = vi.fn(async () => undefined);
    undo.offer('x', run);

    await undo.undo();
    await undo.undo();

    expect(run).toHaveBeenCalledTimes(1);
    expect(undo.current()).toBeNull();
  });

  it('closes before the undo function finishes, so a second click cannot repeat it', async () => {
    let finish!: () => void;
    const run = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    undo.offer('x', run);

    const pending = undo.undo();
    expect(undo.current()).toBeNull();
    finish();
    await pending;
  });

  it('dismiss closes without running anything', () => {
    const run = vi.fn(async () => undefined);
    undo.offer('x', run);

    undo.dismiss();
    void undo.undo();

    expect(undo.current()).toBeNull();
    expect(run).not.toHaveBeenCalled();
  });
});
