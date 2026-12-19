import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChangeBatcher, changedEntityIds } from '../src/state/widgetSync.ts';

describe('changed entity ids', () => {
  it('names added, changed and removed entities once each', () => {
    expect(
      changedEntityIds({
        a: { 'light.kitchen': { s: 'on' } },
        c: { 'switch.coffee': { '+': { s: 'off' } }, 'light.kitchen': { '+': { lu: 1 } } },
        r: ['sensor.gone', 'switch.coffee'],
      }),
    ).toEqual(['light.kitchen', 'switch.coffee', 'sensor.gone']);
  });

  it('is empty for an empty event', () => {
    expect(changedEntityIds({})).toEqual([]);
  });
});

describe('change batcher', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('sends changes close together in one call, after the delay', async () => {
    const sent: string[][] = [];
    const batcher = new ChangeBatcher(async (ids) => void sent.push(ids), 250);
    batcher.add(['light.kitchen']);
    await vi.advanceTimersByTimeAsync(100);
    batcher.add(['switch.coffee', 'light.kitchen']);
    expect(sent).toEqual([]);
    await vi.advanceTimersByTimeAsync(150);
    expect(sent).toEqual([['light.kitchen', 'switch.coffee']]);
  });

  it('sends nothing for nothing', async () => {
    const send = vi.fn(async () => undefined);
    const batcher = new ChangeBatcher(send, 250);
    batcher.add([]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(send).not.toHaveBeenCalled();
  });

  it('holds the next batch while a send is still running, then sends it', async () => {
    const sent: string[][] = [];
    let release: () => void = () => undefined;
    const batcher = new ChangeBatcher(
      (ids) =>
        new Promise<void>((resolve) => {
          sent.push(ids);
          release = resolve;
        }),
      250,
    );
    batcher.add(['a.one']);
    await vi.advanceTimersByTimeAsync(250);
    batcher.add(['a.two']);
    await vi.advanceTimersByTimeAsync(1000);
    expect(sent).toEqual([['a.one']]);
    release();
    await vi.advanceTimersByTimeAsync(250);
    expect(sent).toEqual([['a.one'], ['a.two']]);
  });

  it('keeps going after a failed send', async () => {
    const sent: string[][] = [];
    let fail = true;
    const batcher = new ChangeBatcher(async (ids) => {
      sent.push(ids);
      if (fail) {
        fail = false;
        throw new Error('bridge gone');
      }
    }, 250);
    batcher.add(['a.one']);
    await vi.advanceTimersByTimeAsync(250);
    batcher.add(['a.two']);
    await vi.advanceTimersByTimeAsync(250);
    expect(sent).toEqual([['a.one'], ['a.two']]);
  });

  it('sends nothing after stop', async () => {
    const send = vi.fn(async () => undefined);
    const batcher = new ChangeBatcher(send, 250);
    batcher.add(['a.one']);
    batcher.stop();
    batcher.add(['a.two']);
    await vi.advanceTimersByTimeAsync(1000);
    expect(send).not.toHaveBeenCalled();
  });
});
