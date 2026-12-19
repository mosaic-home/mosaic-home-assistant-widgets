import { useCallback, useEffect, useRef, useState } from 'react';
import { App as CapacitorApp } from '@capacitor/app';
import { BottomSheet, Button, Spinner } from '@mosaic-home/design-system/react';
import { capacitorHttp, loadTokens, storeTokens } from '@mosaic-home/capacitor-home-assistant';
import { homeWidgets, type PlacedWidget } from '@mosaic-home/capacitor-ha-widgets';
import { newConfig, widgetType, type WidgetConfig } from '@mosaic-home/ha-widgets';
import { revokeTokens, type Tokens } from '@mosaic-home/ha-client';
import { forgetAccount, loadAccount, saveAccount, type Account } from '../state/account.ts';
import { Home } from '../state/home.ts';
import { useObservable } from '../state/observable.ts';
import { loadLauncher } from '../state/launcher.ts';
import { DEFAULT_THEME } from '../state/themes.ts';
import { Editor, type Draft } from './Editor.tsx';
import { Gallery, sampleConfig } from './Gallery.tsx';
import { Onboarding } from './Onboarding.tsx';
import { Settings } from './Settings.tsx';

type Screen = { kind: 'gallery' } | { kind: 'edit'; draft: Draft } | { kind: 'settings' };

/** When the launcher opened the app to set up a widget it is placing. */
interface ConfigureRequest {
  widgetId: number;
  type: string | null;
  config: WidgetConfig | null;
  theme: Draft['theme'] | null;
}

export function App() {
  const [home, setHome] = useState<Home | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [configure, setConfigure] = useState<ConfigureRequest | null>(null);
  const [placed, setPlaced] = useState<PlacedWidget[]>([]);
  const [support, setSupport] = useState({ engine: true, pinning: false });
  const [screen, setScreen] = useState<Screen>({ kind: 'gallery' });
  const [howTo, setHowTo] = useState(false);
  const pendingOpen = useRef<number | null>(null);

  const reloadPlaced = useCallback(() => {
    void homeWidgets.list().then((list) => {
      setPlaced(list);
      void loadLauncher(list);
    });
  }, []);

  // Start: the saved account, why the app was opened, what the phone supports.
  useEffect(() => {
    let current: Home | null = null;
    void (async () => {
      const [request, open, supported] = await Promise.all([homeWidgets.takeConfigureRequest(), homeWidgets.takeOpenTarget(), homeWidgets.isSupported()]);
      setConfigure(request);
      setSupport(supported);
      pendingOpen.current = open && 'widgetId' in open ? open.widgetId : null;
      // Live mode's notification: straight to the setting that turns it off.
      if (open && 'target' in open) setScreen({ kind: 'settings' });
      const account = loadAccount();
      const tokens = account ? await loadTokens(account.id) : null;
      if (account && tokens) {
        current = new Home(account, tokens);
        current.start();
        setHome(current);
      }
      setLoaded(true);
      reloadPlaced();
    })();
    return () => current?.stop();
  }, [reloadPlaced]);

  // Widgets placed or changed while the app is open; reconnect and refresh on return.
  useEffect(() => {
    const stops: (() => void)[] = [];
    void homeWidgets.onChanged(reloadPlaced).then((stop) => stops.push(stop));
    void homeWidgets.onOpen((widgetId) => {
      pendingOpen.current = widgetId;
      reloadPlaced();
    }).then((stop) => stops.push(stop));
    void homeWidgets.onOpenLive(() => setScreen({ kind: 'settings' })).then((stop) => stops.push(stop));
    const resume = CapacitorApp.addListener('resume', () => {
      home?.onResume();
      reloadPlaced();
    });
    return () => {
      for (const stop of stops) stop();
      void resume.then((handle) => handle.remove());
    };
  }, [home, reloadPlaced]);

  // A widget's tap opened the app: go to that widget's settings.
  useEffect(() => {
    const id = pendingOpen.current;
    if (id === null || !placed.length) return;
    const widget = placed.find((w) => w.widgetId === id);
    pendingOpen.current = null;
    if (widget) openPlaced(widget);
  }, [placed]);

  const openPlaced = (widget: PlacedWidget) => {
    const typeId = widget.config?.type ?? widget.type ?? 'entity';
    setScreen({
      kind: 'edit',
      draft: {
        mode: 'placed',
        widgetId: widget.widgetId,
        config: widget.config ?? newConfig(typeId),
        theme: widget.theme ?? DEFAULT_THEME,
        ...(widget.width > 0 && widget.height > 0 ? { dp: { width: widget.width, height: widget.height } } : {}),
      },
    });
  };

  // The back button walks back through the app's pages; in the launcher's set-up it cancels.
  useEffect(() => {
    const handle = CapacitorApp.addListener('backButton', () => {
      if (configure) {
        void homeWidgets.finishConfigure(configure.widgetId);
      } else if (screen.kind !== 'gallery') {
        setScreen({ kind: 'gallery' });
      } else {
        void CapacitorApp.minimizeApp();
      }
    });
    return () => void handle.then((h) => h.remove());
  }, [configure, screen]);

  const signedIn = (account: Account, tokens: Tokens) => {
    saveAccount(account);
    const next = new Home(account, tokens);
    void storeTokens(account.id, tokens).then(() => {
      next.start();
      setHome(next);
    });
  };

  const signOut = async () => {
    if (!home) return;
    // End the login in Home Assistant too, when it can be reached; the phone forgets it either way.
    const refresh = home.tokens.current.refreshToken;
    const base = home.baseUrl;
    if (refresh && base) await revokeTokens(capacitorHttp, base, refresh).catch(() => undefined);
    home.stop();
    await forgetAccount(home.account);
    await homeWidgets.setAccount(null);
    setHome(null);
    setScreen({ kind: 'gallery' });
  };

  const save = async (draft: Draft) => {
    if (draft.mode === 'configure' && draft.widgetId !== undefined) {
      await homeWidgets.finishConfigure(draft.widgetId, { config: draft.config, theme: draft.theme });
      return;
    }
    if (draft.mode === 'placed' && draft.widgetId !== undefined) {
      await homeWidgets.save(draft.widgetId, draft.config, draft.theme);
      reloadPlaced();
      setScreen({ kind: 'gallery' });
      return;
    }
    const requested = support.pinning && (await homeWidgets.pin(draft.config, draft.theme));
    if (!requested) setHowTo(true);
    else setScreen({ kind: 'gallery' });
  };

  if (!loaded) {
    return (
      <div className="center">
        <Spinner label="Starting" />
      </div>
    );
  }

  if (!home) return <Onboarding onSignedIn={signedIn} />;

  if (configure) {
    return <ConfigureFlow home={home} request={configure} canPin={support.pinning} onSave={save} onCancel={() => void homeWidgets.finishConfigure(configure.widgetId)} />;
  }

  return (
    <>
      {screen.kind === 'edit' ? (
        <Editor key={screen.draft.widgetId ?? screen.draft.config.type} home={home} draft={screen.draft} canPin={support.pinning} onBack={() => setScreen({ kind: 'gallery' })} onSave={save} />
      ) : screen.kind === 'settings' ? (
        <Settings home={home} onBack={() => setScreen({ kind: 'gallery' })} onSignOut={() => void signOut()} />
      ) : (
        <Gallery
          home={home}
          placed={placed}
          engine={support.engine}
          onEdit={openPlaced}
          onAdd={(config) => setScreen({ kind: 'edit', draft: { mode: 'new', config, theme: DEFAULT_THEME } })}
          onSettings={() => setScreen({ kind: 'settings' })}
        />
      )}
      <BottomSheet
        open={howTo}
        onClose={() => setHowTo(false)}
        title="Add it from your home screen"
        footer={
          <Button variant="primary" fullWidth onClick={() => setHowTo(false)}>
            Got it
          </Button>
        }
      >
        <ol className="howto">
          <li>Long-press an empty spot on your home screen.</li>
          <li>Choose Widgets, then find Mosaic Widgets.</li>
          <li>Drag the widget you want onto the home screen, then set it up here.</li>
        </ol>
      </BottomSheet>
    </>
  );
}

/** The launcher is placing a widget: set it up, then hand it back. */
function ConfigureFlow({
  home,
  request,
  canPin,
  onSave,
  onCancel,
}: {
  home: Home;
  request: ConfigureRequest;
  canPin: boolean;
  onSave: (draft: Draft) => Promise<void>;
  onCancel: () => void;
}) {
  const { states, areas } = useObservable(home.state);
  const typeId = request.config?.type ?? request.type ?? 'entity';
  const type = widgetType(typeId);
  // Start from the first fitting entity once the states are in, unless the widget has settings already.
  if (!request.config && !states) {
    return (
      <div className="center">
        <Spinner label="Loading your home" />
      </div>
    );
  }
  const config = request.config ?? (type && states ? sampleConfig(type, states, areas) : newConfig(typeId));
  return (
    <Editor
      home={home}
      draft={{ mode: 'configure', widgetId: request.widgetId, config, theme: request.theme ?? DEFAULT_THEME }}
      canPin={canPin}
      onBack={onCancel}
      onSave={onSave}
    />
  );
}
