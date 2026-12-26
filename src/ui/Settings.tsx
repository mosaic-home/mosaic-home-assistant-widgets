import { useEffect, useState } from 'react';
import { Button, List, ListItem, PageHeader, Select, Switch } from '@mosaic-home/design-system/react';
import { homeWidgets, type LiveState } from '@mosaic-home/capacitor-ha-widgets';
import { APP_COMMIT } from '../commit.ts';
import { APP_VERSION, PRIVACY_URL, SOURCE_URL } from '../config.ts';
import type { Home } from '../state/home.ts';
import { useObservable } from '../state/observable.ts';

const INTERVALS = [
  { value: '15', label: 'Every 15 minutes' },
  { value: '30', label: 'Every 30 minutes' },
  { value: '60', label: 'Every hour' },
  { value: '180', label: 'Every 3 hours' },
  { value: '0', label: 'Only when tapped or the app opens' },
];

export function Settings({ home, onBack, onSignOut }: { home: Home; onBack: () => void; onSignOut: () => void }) {
  const { config, connection, route } = useObservable(home.state);
  const [interval, setIntervalValue] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [live, setLive] = useState<LiveState | null>(null);

  const [ask, setAsk] = useState<boolean | null>(null);

  useEffect(() => {
    void homeWidgets.getConfirm().then(setAsk);
    void homeWidgets.getInterval().then((minutes) => setIntervalValue(String(minutes)));
    void homeWidgets.getLive().then(setLive);
  }, []);

  const changeLive = async (on: boolean) => {
    setLive((s) => (s ? { ...s, on } : s));
    setLive(await homeWidgets.setLive(on));
  };

  const changeAsk = (on: boolean) => {
    setAsk(on);
    void homeWidgets.setConfirm(on);
  };

  const changeInterval = (value: string) => {
    setIntervalValue(value);
    void homeWidgets.setInterval(Number(value));
  };

  const refresh = async () => {
    setRefreshing(true);
    try {
      await homeWidgets.refresh();
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <div className="page">
      <PageHeader level={2} title="Settings" back={{ label: 'Back', onClick: onBack }} />

      <section>
        <h2 className="section-title">Home Assistant</h2>
        <List>
          <ListItem
            icon="home"
            title={config?.location_name ?? home.account.instanceName}
            subtitle={`${home.account.userName} · ${connection.status === 'ready' ? (route?.kind === 'internal' || route?.kind === 'setup' ? 'Connected at home' : 'Connected') : 'Not connected'}`}
          />
        </List>
      </section>

      <section className="editor-fields">
        <h2 className="section-title">Widgets</h2>
        {interval !== null ? (
          <Select
            label="Update in the background"
            helper="More often keeps them fresher and uses a little more battery. Widgets also update when you tap them and while the app is open."
            options={INTERVALS}
            value={interval}
            onChange={(e) => changeInterval(e.target.value)}
          />
        ) : null}
        {live && homeWidgets.available ? (
          <Switch
            row
            label="Live while the screen is on"
            description={
              live.on && !live.notifications
                ? 'Notifications are off, so it shows only under running apps.'
                : 'Changes show within seconds. Silent notification, more battery.'
            }
            checked={live.on}
            onChange={(e) => void changeLive(e.target.checked)}
          />
        ) : null}
        {ask !== null && homeWidgets.available ? <Switch row label="Ask before acting" checked={ask} onChange={(e) => changeAsk(e.target.checked)} /> : null}
        <Button icon="refresh" loading={refreshing} onClick={() => void refresh()}>
          Update all widgets now
        </Button>
      </section>

      <section>
        <h2 className="section-title">About</h2>
        <List>
          <ListItem icon="info" title="Privacy policy" subtitle="What the app stores and sends" chevron onClick={() => window.open(PRIVACY_URL, '_blank')} />
          <ListItem icon="share" title="Source code" subtitle="Open source, Apache-2.0" chevron onClick={() => window.open(SOURCE_URL, '_blank')} />
          <ListItem icon="star" title="Version" subtitle={`${APP_VERSION} · ${APP_COMMIT}`} />
        </List>
      </section>

      <section>
        <Button variant="danger" fullWidth onClick={onSignOut}>
          Sign out
        </Button>
        <p className="hint">Widgets on the home screen stop updating until you sign in again.</p>
      </section>
    </div>
  );
}
