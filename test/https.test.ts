import { describe, expect, it } from 'vitest';
import { encryptedUrls, httpsOffer, replaceSignIn, type SwapSteps } from '../src/state/https.ts';

describe('the https offer', () => {
  it('offers the same host and port over https for a public http address', () => {
    expect(httpsOffer({ setup: 'http://ha.example.com:8123' })).toBe('https://ha.example.com:8123');
    expect(httpsOffer({ setup: 'http://homeassistant.local:8123', external: 'http://ha.example.com' })).toBe('https://ha.example.com');
  });

  it('offers nothing for home and https addresses', () => {
    expect(httpsOffer({ setup: 'http://homeassistant.local:8123', internal: 'http://192.168.1.20:8123' })).toBeNull();
    expect(httpsOffer({ setup: 'https://ha.example.com', external: null, cloud: 'https://abc.ui.nabu.casa' })).toBeNull();
  });

  it('drops only the unencrypted addresses outside the home', () => {
    expect(encryptedUrls({ setup: 'https://ha.example.com', internal: 'http://homeassistant.local:8123', external: 'http://ha.example.com' })).toEqual({
      setup: 'https://ha.example.com',
      internal: 'http://homeassistant.local:8123',
      external: null,
    });
  });
});

/** Steps that write down what was done, in order. */
function recorder(fail: { store?: boolean; revoke?: boolean } = {}): { done: string[]; steps: SwapSteps } {
  const done: string[] = [];
  const note = (what: string) => void done.push(what);
  return {
    done,
    steps: {
      stopOld: () => note('stop'),
      storeNew: async () => {
        note('store');
        if (fail.store) throw new Error('no storage');
      },
      restoreOld: () => note('restore'),
      startNew: () => note('start'),
      forgetOld: async () => note('forget'),
      revoke: async (base, token) => {
        note(`revoke ${token} at ${base}`);
        if (fail.revoke) throw new Error('offline');
      },
    },
  };
}

const old = { id: 'person-1', refreshToken: 'old-refresh', baseUrl: 'http://ha.example.com' };
const next = { id: 'person-1', baseUrl: 'https://ha.example.com' };

describe('replacing the login', () => {
  it('revokes the old login over https once the new one runs, and keeps the account', async () => {
    const { done, steps } = recorder();
    await replaceSignIn(old, next, steps);
    expect(done).toEqual(['stop', 'store', 'start', 'revoke old-refresh at https://ha.example.com']);
  });

  it('forgets the old account when someone else signed in, revoking where it was', async () => {
    const { done, steps } = recorder();
    await replaceSignIn(old, { ...next, id: 'person-2' }, steps);
    expect(done).toEqual(['stop', 'store', 'start', 'forget', 'revoke old-refresh at http://ha.example.com']);
  });

  it('keeps the old login when the new one cannot be stored', async () => {
    const { done, steps } = recorder({ store: true });
    await expect(replaceSignIn(old, next, steps)).rejects.toThrow('no storage');
    expect(done).toEqual(['stop', 'store', 'restore']);
  });

  it('has nothing to revoke for a long-lived token, and shrugs off a failed revoke', async () => {
    const llat = recorder();
    await replaceSignIn({ ...old, refreshToken: null }, next, llat.steps);
    expect(llat.done).toEqual(['stop', 'store', 'start']);
    await expect(replaceSignIn(old, next, recorder({ revoke: true }).steps)).resolves.toBeUndefined();
  });
});
