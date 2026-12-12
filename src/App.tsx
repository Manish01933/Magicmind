import React, { useEffect, useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { FavoritesBrowserMagician } from './components/FavoritesBrowserMagician.tsx';
import { SyncSpectatorReceiver } from './components/SyncSpectatorReceiver.tsx';

function isSpectatorRoute(): boolean {
  const path = window.location.pathname;
  return /^\/[sm]\/?$/i.test(path);
}

function FavoritesSyncApp() {
  const [spectatorMode, setSpectatorMode] = useState<boolean>(() => isSpectatorRoute());

  useEffect(() => {
    const onPop = () => setSpectatorMode(isSpectatorRoute());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  if (spectatorMode) {
    return <SyncSpectatorReceiver />;
  }

  return <FavoritesBrowserMagician />;
}

export default function App() {
  return (
    <ErrorBoundary>
      <FavoritesSyncApp />
    </ErrorBoundary>
  );
}
