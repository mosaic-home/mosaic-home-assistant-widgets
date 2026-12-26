import {
  HaConnection,
  HaError,
  authorizeUrl,
  candidateBaseUrls,
  createPkce,
  exchangeCode,
  firstReachable,
  getConfig,
  getCurrentUser,
  isLocalHost,
  longLivedTokens,
  parseRedirect,
  supportsPkce,
  type Tokens,
  type UrlKind,
} from '@mosaic-home/ha-client';
import { encryptedUrls } from './https.ts';
import { capacitorHttp, forgetTokens, nativeLogin } from '@mosaic-home/capacitor-home-assistant';
import { OAUTH_CLIENT } from '../config.ts';

export type InstanceUrls = Partial<Record<UrlKind, string | null>>;

/** The person signed in, and their Home Assistant. Its tokens are kept in Keystore-backed storage. */
export interface Account {
  id: string;
  userName: string;
  instanceName: string;
  urls: InstanceUrls;
  tokenKind: Tokens['kind'];
  /** Signed in over https: unencrypted addresses outside the home are never kept for this account. */
  secureOnly?: boolean;
}

const ACCOUNT_KEY = 'mosaic.widgets.account';

export function loadAccount(): Account | null {
  try {
    const raw = localStorage.getItem(ACCOUNT_KEY);
    return raw ? (JSON.parse(raw) as Account) : null;
  } catch {
    return null;
  }
}

export function saveAccount(account: Account | null): void {
  try {
    if (account) localStorage.setItem(ACCOUNT_KEY, JSON.stringify(account));
    else localStorage.removeItem(ACCOUNT_KEY);
  } catch {
    // Kept for this session only.
  }
}

export async function forgetAccount(account: Account): Promise<void> {
  saveAccount(null);
  await forgetTokens(account.id);
}

function randomState(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Works out which base URL a typed address means (scheme and port are optional) by checking where
 * Home Assistant actually answers, before showing its login page.
 */
export async function checkServer(input: string): Promise<string> {
  const candidates = candidateBaseUrls(input);
  try {
    return await firstReachable(capacitorHttp, candidates, 8_000);
  } catch {
    const host = new URL(candidates[0]!).hostname;
    throw new HaError(
      'network',
      isLocalHost(host)
        ? `Couldn't find Home Assistant at ${host}. Is this phone on the same network?`
        : `Couldn't find Home Assistant at ${host}. Check the address, or use your Nabu Casa link.`,
    );
  }
}

export async function loginWithBrowser(baseUrl: string): Promise<Tokens> {
  const state = randomState();
  const pkce = (await supportsPkce(capacitorHttp, baseUrl)) ? await createPkce() : null;
  const redirect = await nativeLogin(authorizeUrl(baseUrl, OAUTH_CLIENT, state, pkce?.challenge), OAUTH_CLIENT.redirectUri, new URL(baseUrl).host);
  const code = parseRedirect(redirect, OAUTH_CLIENT, state);
  return exchangeCode(capacitorHttp, baseUrl, OAUTH_CLIENT, code, Date.now(), pkce?.verifier);
}

export function loginWithToken(token: string): Tokens {
  const trimmed = token.trim();
  if (trimmed.length < 20) throw new HaError('protocol', 'That token looks too short');
  return longLivedTokens(trimmed);
}

/** Connects once with fresh tokens to learn who and where this account is. */
export async function identify(baseUrl: string, tokens: Tokens): Promise<Account> {
  const connection = new HaConnection({
    resolveUrl: async () => baseUrl,
    accessToken: async () => tokens.accessToken,
    backoffInitialMs: 500,
  });
  connection.start();
  try {
    await connection.whenReady(15_000);
    const [config, user] = await Promise.all([getConfig(connection), getCurrentUser(connection)]);
    const secureOnly = baseUrl.startsWith('https:');
    const urls = { setup: baseUrl, internal: config.internal_url, external: config.external_url };
    return {
      id: user.id,
      userName: user.name,
      instanceName: config.location_name,
      urls: secureOnly ? encryptedUrls(urls) : urls,
      tokenKind: tokens.kind,
      secureOnly,
    };
  } catch (error) {
    if (connection.state.status === 'auth-failed') throw new HaError('auth', 'Home Assistant did not accept that login');
    throw error;
  } finally {
    connection.stop();
  }
}
