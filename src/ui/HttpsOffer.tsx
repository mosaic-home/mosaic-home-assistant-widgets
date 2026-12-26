import { Alert, Button } from '@mosaic-home/design-system/react';
import type { Home } from '../state/home.ts';
import { httpsOffer } from '../state/https.ts';
import { useObservable } from '../state/observable.ts';

/** Offers a new sign-in over https while an unencrypted address outside the home is saved. */
export function HttpsOffer({ home, onSignIn, onLater }: { home: Home; onSignIn: (address: string) => void; onLater: () => void }) {
  const { urls } = useObservable(home.state);
  const address = httpsOffer(urls);
  if (!address) return null;
  return (
    <Alert tone="warning" title="Not encrypted">
      Away from home this connection can be read on the way.
      <span className="offer-actions">
        <Button variant="primary" size="small" onClick={() => onSignIn(address)}>
          Sign in with https
        </Button>
        <Button variant="text" size="small" onClick={onLater}>
          Later
        </Button>
      </span>
    </Alert>
  );
}
