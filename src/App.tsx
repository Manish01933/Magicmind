import React, { useCallback, useEffect, useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { FavoritesBrowserMagician } from './components/FavoritesBrowserMagician.tsx';
import { SyncSpectatorReceiver } from './components/SyncSpectatorReceiver.tsx';
import { MagicCalculatorMagician } from './components/MagicCalculatorMagician.tsx';
import { MagicCalculatorSpectator } from './components/MagicCalculatorSpectator.tsx';
import { MagicDeckMagician } from './components/MagicDeckMagician.tsx';
import { MagicDeckSpectator } from './components/MagicDeckSpectator.tsx';
import { TrickLauncherHome } from './components/TrickLauncherHome.tsx';

type AppRoute =
  | 'launcher'
  | 'web_magician'
  | 'web_spectator'
  | 'calc_magician'
  | 'calc_spectator'
  | 'deck_magician'
  | 'deck_spectator';

function resolveRoute(pathname: string): AppRoute {
  const clean = pathname.toLowerCase().replace(/\/+$/, '') || '/';
  if (clean === '/s' || clean === '/m') return 'web_spectator';
  if (clean === '/c') return 'calc_spectator';
  if (clean === '/d') return 'deck_spectator';
  if (clean === '/web') return 'web_magician';
  if (clean === '/calc') return 'calc_magician';
  if (clean === '/deck') return 'deck_magician';
  return 'launcher';
}

function MagicSuiteRouter() {
  const [route, setRoute] = useState<AppRoute>(() => resolveRoute(window.location.pathname));

  useEffect(() => {
    const onPop = () => setRoute(resolveRoute(window.location.pathname));
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const navigate = useCallback((path: string) => {
    if (window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
    setRoute(resolveRoute(path));
  }, []);

  if (route === 'web_spectator') {
    return <SyncSpectatorReceiver />;
  }

  if (route === 'calc_spectator') {
    return <MagicCalculatorSpectator />;
  }

  if (route === 'deck_spectator') {
    return <MagicDeckSpectator />;
  }

  if (route === 'web_magician') {
    return (
      <FavoritesBrowserMagician
        onBackToLauncher={() => navigate('/')}
        onSwitchToCalc={() => navigate('/calc')}
      />
    );
  }

  if (route === 'calc_magician') {
    return (
      <MagicCalculatorMagician
        onBackToLauncher={() => navigate('/')}
        onSwitchToWeb={() => navigate('/web')}
      />
    );
  }

  if (route === 'deck_magician') {
    return (
      <MagicDeckMagician
        onBackToLauncher={() => navigate('/')}
        onSwitchToWeb={() => navigate('/web')}
        onSwitchToCalc={() => navigate('/calc')}
      />
    );
  }

  return (
    <TrickLauncherHome
      onSelectTrick={(trick) =>
        navigate(trick === 'web' ? '/web' : trick === 'calc' ? '/calc' : '/deck')
      }
    />
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MagicSuiteRouter />
    </ErrorBoundary>
  );
}
