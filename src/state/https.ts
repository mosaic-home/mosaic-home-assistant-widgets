/**
 * A login saved with an unencrypted address outside the home: offering to sign in again over https, and
 * putting the new login in the old one's place.
 */
import { httpsVersion, unencryptedRemoteUrls } from '@mosaic-home/ha-client';
import type { InstanceUrls } from './account.ts';

/** The https address to offer for these saved ones, or null when none needs it. */
export function httpsOffer(urls: InstanceUrls): string | null {
  const [first] = unencryptedRemoteUrls(urls);
  return first ? httpsVersion(first) : null;
}

/** The same addresses without the unencrypted ones outside the home. */
export function encryptedUrls(urls: InstanceUrls): InstanceUrls {
  const dropped = new Set(unencryptedRemoteUrls(urls));
  return Object.fromEntries(Object.entries(urls).map(([kind, url]) => [kind, url && dropped.has(url) ? null : url]));
}

export interface SwapSteps {
  /** Ends the old connection; it must save nothing afterwards. */
  stopOld(): void;
  storeNew(): Promise<void>;
  /** Brings the old login back when the new one could not be stored. */
  restoreOld(): void;
  startNew(): void;
  /** Removes the old account's tokens from the phone (another account than the new one). */
  forgetOld(): Promise<void>;
  revoke(baseUrl: string, refreshToken: string): Promise<void>;
}

/**
 * Replaces one login with another. The old one is revoked in Home Assistant only once the new one is in
 * place, and only as far as it can be: a long-lived token has nothing to revoke.
 */
export async function replaceSignIn(
  old: { id: string; refreshToken: string | null; baseUrl: string | null },
  next: { id: string; baseUrl: string },
  steps: SwapSteps,
): Promise<void> {
  steps.stopOld();
  try {
    await steps.storeNew();
  } catch (error) {
    steps.restoreOld();
    throw error;
  }
  steps.startNew();
  const same = old.id === next.id;
  if (!same) await steps.forgetOld().catch(() => undefined);
  // The same person on the same Home Assistant: revoke over the new, encrypted address.
  const base = same ? next.baseUrl : old.baseUrl;
  if (old.refreshToken && base) void steps.revoke(base, old.refreshToken).catch(() => undefined);
}
