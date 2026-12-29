import React, { useCallback, useEffect, useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { FavoritesBrowserMagician } from './components/FavoritesBrowserMagician.tsx';
import { SyncSpectatorReceiver } from './components/SyncSpectatorReceiver.tsx';
import { MagicCalculatorMagician } from './components/MagicCalculatorMagician.tsx';
import { MagicCalculatorSpectator } from './components/MagicCalculatorSpectator.tsx';
import { MagicDeckMagician } from './components/MagicDeckMagician.tsx';
import { MagicDeckSpectator } from './components/MagicDeckSpectator.tsx';
import { MagicComboMagician } from './components/MagicComboMagician.tsx';
import { MagicComboSpectator } from './components/MagicComboSpectator.tsx';
import { HypermnesiaContactsApp } from './components/HypermnesiaContactsApp.tsx';
import { HypermnesiaPeekScreen } from './components/HypermnesiaPeekScreen.tsx';
import { DualityVideoPlayer } from './components/DualityVideoPlayer.tsx';
import { DualityTransmitter } from './components/DualityTransmitter.tsx';
import { MagicVoiceVanishMagician } from './components/MagicVoiceVanishMagician.tsx';
import { MagicVoiceVanishSpectator } from './components/MagicVoiceVanishSpectator.tsx';
import { MagicVoiceNotesMagician } from './components/MagicVoiceNotesMagician.tsx';
import { MagicVoiceNotesSpectator } from './components/MagicVoiceNotesSpectator.tsx';
import { MagicStrangerMagician } from './components/MagicStrangerMagician.tsx';
import { MagicStrangerSpectator } from './components/MagicStrangerSpectator.tsx';
import { StrangerCueScreen } from './components/StrangerCueScreen.tsx';
import { StrangerDoodlePad } from './components/StrangerDoodlePad.tsx';
import { MasterLinkView } from './components/MasterLinkView.tsx';
import { TrickLauncherHome } from './components/TrickLauncherHome.tsx';

type AppRoute =
  | 'launcher'
  | 'web_magician'
  | 'web_spectator'
  | 'calc_magician'
  | 'calc_spectator'
  | 'deck_magician'
  | 'deck_spectator'
  | 'combo_magician'
  | 'combo_spectator'
  | 'hm_contacts'
  | 'hm_peek'
  | 'duality_player'
  | 'duality_tx'
  | 'voice_magician'
  | 'voice_spectator'
  | 'notes_magician'
  | 'notes_spectator'
  | 'stranger_magician'
  | 'stranger_spectator'
  | 'stranger_doodle'
  | 'stranger_cue'
  | 'master_go';

function resolveRoute(pathname: string): AppRoute {
  const clean = pathname.toLowerCase().replace(/\/+$/, '') || '/';
  if (clean === '/s' || clean === '/m') return 'web_spectator';
  if (clean === '/c') return 'calc_spectator';
  if (clean === '/d') return 'deck_spectator';
  if (clean === '/x') return 'combo_spectator';
  if (clean === '/p') return 'hm_peek';
  if (clean === '/t') return 'duality_tx';
  if (clean === '/v') return 'voice_spectator';
  if (clean === '/n') return 'notes_spectator';
  if (clean === '/web') return 'web_magician';
  if (clean === '/calc') return 'calc_magician';
  if (clean === '/deck') return 'deck_magician';
  if (clean === '/combo') return 'combo_magician';
  if (clean === '/contacts') return 'hm_contacts';
  if (clean === '/video') return 'duality_player';
  if (clean === '/voice') return 'voice_magician';
  if (clean === '/notes') return 'notes_magician';
  if (clean === '/stranger') return 'stranger_magician';
  if (clean === '/call') return 'stranger_spectator';
  if (clean === '/doodle') return 'stranger_doodle';
  if (clean === '/sc') return 'stranger_cue';
  if (clean === '/go') return 'master_go';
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

  if (route === 'master_go') {
    return <MasterLinkView />;
  }

  if (route === 'web_spectator') {
    return <SyncSpectatorReceiver />;
  }

  if (route === 'calc_spectator') {
    return <MagicCalculatorSpectator />;
  }

  if (route === 'deck_spectator') {
    return <MagicDeckSpectator />;
  }

  if (route === 'combo_spectator') {
    return <MagicComboSpectator />;
  }

  if (route === 'hm_peek') {
    return <HypermnesiaPeekScreen />;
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

  if (route === 'combo_magician') {
    return <MagicComboMagician onBackToLauncher={() => navigate('/')} />;
  }

  if (route === 'hm_contacts') {
    return <HypermnesiaContactsApp onBackToLauncher={() => navigate('/')} />;
  }

  if (route === 'duality_tx') {
    return <DualityTransmitter />;
  }

  if (route === 'duality_player') {
    return <DualityVideoPlayer onBackToLauncher={() => navigate('/')} />;
  }

  if (route === 'voice_spectator') {
    return <MagicVoiceVanishSpectator />;
  }

  if (route === 'voice_magician') {
    return <MagicVoiceVanishMagician onBackToLauncher={() => navigate('/')} />;
  }

  if (route === 'notes_spectator') {
    return <MagicVoiceNotesSpectator />;
  }

  if (route === 'notes_magician') {
    return <MagicVoiceNotesMagician onBackToLauncher={() => navigate('/')} />;
  }

  if (route === 'stranger_spectator') {
    return (
      <MagicStrangerSpectator
        onOpenStudio={() => navigate('/stranger')}
        onBackToLauncher={() => navigate('/')}
      />
    );
  }

  if (route === 'stranger_doodle') {
    return (
      <StrangerDoodlePad
        onBackToLauncher={() => navigate('/')}
        onOpenDialer={() => navigate('/call')}
      />
    );
  }

  if (route === 'stranger_cue') {
    return <StrangerCueScreen />;
  }

  if (route === 'stranger_magician') {
    return <MagicStrangerMagician onBackToLauncher={() => navigate('/')} />;
  }

  return (
    <TrickLauncherHome
      onSelectTrick={(trick) =>
        navigate(
          trick === 'web'
            ? '/web'
            : trick === 'calc'
            ? '/calc'
            : trick === 'deck'
            ? '/deck'
            : trick === 'combo'
            ? '/combo'
            : trick === 'contacts'
            ? '/contacts'
            : trick === 'voice'
            ? '/voice'
            : trick === 'notes'
            ? '/notes'
            : trick === 'stranger'
            ? '/stranger'
            : trick === 'stranger_dialer'
            ? '/call'
            : trick === 'stranger_doodle'
            ? '/doodle'
            : '/video'
        )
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
