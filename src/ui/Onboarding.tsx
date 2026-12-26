import { useEffect, useState } from 'react';
import { Alert, Button, List, ListItem, TextArea, TextField } from '@mosaic-home/design-system/react';
import { HaError, type Tokens } from '@mosaic-home/ha-client';
import { discoverServers, isNative, type DiscoveredServer } from '@mosaic-home/capacitor-home-assistant';
import { checkServer, identify, loginWithBrowser, loginWithToken, type Account } from '../state/account.ts';

/** Finding Home Assistant and signing in: found on the network, or by address; a token as a fallback. */
export function Onboarding({
  onSignedIn,
  initialAddress = '',
  onCancel,
}: {
  onSignedIn: (account: Account, tokens: Tokens) => void | Promise<void>;
  /** Filled into the address field, still editable. */
  initialAddress?: string;
  /** Given when someone already signed in may go back. */
  onCancel?: () => void;
}) {
  const [servers, setServers] = useState<DiscoveredServer[]>([]);
  const [address, setAddress] = useState(initialAddress);
  const [token, setToken] = useState('');
  const [useToken, setUseToken] = useState(!isNative);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let stop: (() => void) | null = null;
    let cancelled = false;
    void discoverServers((server) => setServers((list) => (list.some((s) => s.url === server.url) ? list : [...list, server]))).then((stopper) => {
      if (cancelled) stopper();
      else stop = stopper;
    });
    return () => {
      cancelled = true;
      stop?.();
    };
  }, []);

  const signIn = async (input: string) => {
    setError(null);
    setBusy(input);
    try {
      const baseUrl = await checkServer(input);
      const tokens = useToken ? loginWithToken(token) : await loginWithBrowser(baseUrl);
      const account = await identify(baseUrl, tokens);
      await onSignedIn(account, tokens);
    } catch (e) {
      if (e instanceof HaError && e.kind === 'cancelled') setError(null);
      else setError(e instanceof Error ? e.message : 'Could not sign in');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="page onboarding">
      <div className="onboarding-logo" aria-hidden="true">
        <span />
        <span />
        <span />
      </div>
      <h1 className="onboarding-title">Mosaic Widgets</h1>
      <p className="onboarding-text">
        Home-screen widgets for your Home Assistant: lights, heating, sensors, media, weather and more, each one set up
        the way you like. The app talks only to your own Home Assistant.
      </p>

      {error ? <Alert tone="danger">{error}</Alert> : null}

      {servers.length ? (
        <section>
          <h2 className="section-title">Found on this network</h2>
          <List>
            {servers.map((server) => (
              <ListItem
                key={server.url}
                icon="home"
                title={server.name}
                subtitle={server.url}
                chevron
                disabled={busy !== null || (useToken && token.trim().length < 20)}
                onClick={() => void signIn(server.url)}
              />
            ))}
          </List>
        </section>
      ) : null}

      <section className="editor-fields">
        <h2 className="section-title">{servers.length ? 'Or type its address' : 'Your Home Assistant'}</h2>
        <TextField
          label="Address"
          placeholder="homeassistant.local:8123"
          inputMode="url"
          autoCapitalize="off"
          autoCorrect="off"
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && address.trim()) void signIn(address.trim());
          }}
        />
        {useToken ? (
          <TextArea
            label="Long-lived access token"
            helper="Make one in Home Assistant: your profile, Security, Long-lived access tokens."
            value={token}
            onChange={(e) => setToken(e.target.value)}
          />
        ) : null}
        <Button variant="primary" fullWidth loading={busy === address.trim() && busy !== ''} disabled={!address.trim() || busy !== null || (useToken && token.trim().length < 20)} onClick={() => void signIn(address.trim())}>
          Sign in
        </Button>
        {isNative ? (
          <Button variant="text" fullWidth onClick={() => setUseToken((v) => !v)}>
            {useToken ? 'Sign in with your Home Assistant login instead' : 'Use a long-lived access token instead'}
          </Button>
        ) : null}
        {onCancel ? (
          <Button variant="text" fullWidth disabled={busy !== null} onClick={onCancel}>
            Cancel
          </Button>
        ) : null}
      </section>
    </div>
  );
}
