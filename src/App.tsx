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
import { VesperMagicianStudio } from './components/VesperMagicianStudio.tsx';
import { VesperStatsSpectator } from './components/VesperStatsSpectator.tsx';
import { VesperGoogleBridge } from './components/VesperGoogleBridge.tsx';
import { VesperDeckSpectator } from './components/VesperDeckSpectator.tsx';
import { VesperDisguisePeek } from './components/VesperDisguisePeek.tsx';
import { VesperInceptionReveal } from './components/VesperInceptionReveal.tsx';
import { VesperFocusReveal } from './components/VesperFocusReveal.tsx';
import { VesperCognitoReveal } from './components/VesperCognitoReveal.tsx';
import { VesperFmRadioReveal } from './components/VesperFmRadioReveal.tsx';
import { MagicAirStudio } from './components/MagicAirStudio.tsx';
import { MagicAirSpectator } from './components/MagicAirSpectator.tsx';
import { MagicAirCalculator } from './components/MagicAirCalculator.tsx';
import { MagicAirBrowser } from './components/MagicAirBrowser.tsx';
import { NoteCastMagician } from './components/NoteCastMagician.tsx';
import { NoteCastSpectator } from './components/NoteCastSpectator.tsx';
import { InkPaperMagician } from './components/InkPaperMagician.tsx';
import { InkPaperSpectator } from './components/InkPaperSpectator.tsx';
import { TrickLauncherHome } from './components/TrickLauncherHome.tsx';
import { AdminAuthGate } from './components/AdminAuthGate.tsx';
import { useGlobalFullscreenGuard } from './hooks/useRoutineScreenLock.ts';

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
  | 'master_go'
  | 'vesper_studio'
  | 'vesper_stats'
  | 'vesper_google'
  | 'vesper_deck'
  | 'vesper_peek'
  | 'vesper_inception'
  | 'vesper_focus'
  | 'vesper_cognito'
  | 'vesper_radio'
  | 'air_studio'
  | 'air_spectator'
  | 'air_calc'
  | 'air_web'
  | 'notecast_magician'
  | 'notecast_spectator'
  | 'inkpaper_magician'
  | 'inkpaper_spectator';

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
  if (clean === '/vesper') return 'vesper_studio';
  if (clean === '/vesper/inception') return 'vesper_inception';
  if (clean === '/vesper/focus') return 'vesper_focus';
  if (clean === '/vesper/cognito') return 'vesper_cognito';
  if (clean === '/vesper/radio' || clean === '/vesper/fm') return 'vesper_radio';
  if (clean === '/stats' || clean.startsWith('/stats/')) return 'vesper_stats';
  if (clean === '/g') return 'vesper_google';
  if (clean === '/vdeck' || clean.startsWith('/vdeck/')) return 'vesper_deck';
  if (clean === '/vp') return 'vesper_peek';
  if (clean === '/magic-air' || clean === '/air/studio') return 'air_studio';
  if (clean === '/air/calc') return 'air_calc';
  if (clean === '/air/web') return 'air_web';
  if (clean === '/air') return 'air_spectator';
  if (clean === '/notecast') return 'notecast_magician';
  if (clean === '/nc') return 'notecast_spectator';
  if (clean === '/inkpad') return 'inkpaper_magician';
  if (clean === '/ip') return 'inkpaper_spectator';
  return 'launcher';
}

function extractSlug(pathname: string, prefix: string): string {
  const clean = pathname.toLowerCase().replace(/\/+$/, '');
  if (clean.startsWith(`${prefix}/`)) {
    return clean.slice(prefix.length + 1).split('/')[0] || '';
  }
  return '';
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

  // Enforce hidden browser header bar & system navigation bar on ALL trick routes (magician + spectator)
  useGlobalFullscreenGuard(route !== 'launcher');

  const isSpectatorRoute =
    route === 'master_go' ||
    route === 'vesper_stats' ||
    route === 'vesper_google' ||
    route === 'vesper_deck' ||
    route === 'air_spectator' ||
    route === 'air_calc' ||
    route === 'air_web' ||
    route === 'web_spectator' ||
    route === 'calc_spectator' ||
    route === 'deck_spectator' ||
    route === 'combo_spectator' ||
    route === 'hm_peek' ||
    route === 'duality_tx' ||
    route === 'voice_spectator' ||
    route === 'notes_spectator' ||
    route === 'notecast_spectator' ||
    route === 'inkpaper_spectator' ||
    route === 'stranger_spectator' ||
    route === 'stranger_doodle';

  if (isSpectatorRoute) {
    if (route === 'master_go') return <MasterLinkView />;
    if (route === 'vesper_stats') {
      return <VesperStatsSpectator slug={extractSlug(window.location.pathname, '/stats')} />;
    }
    if (route === 'vesper_google') return <VesperGoogleBridge onNavigate={navigate} />;
    if (route === 'vesper_deck') {
      return <VesperDeckSpectator slug={extractSlug(window.location.pathname, '/vdeck')} />;
    }
    if (route === 'air_spectator') return <MagicAirSpectator />;
    if (route === 'air_calc') return <MagicAirCalculator />;
    if (route === 'air_web') return <MagicAirBrowser />;
    if (route === 'web_spectator') return <SyncSpectatorReceiver />;
    if (route === 'calc_spectator') return <MagicCalculatorSpectator />;
    if (route === 'deck_spectator') return <MagicDeckSpectator />;
    if (route === 'combo_spectator') return <MagicComboSpectator />;
    if (route === 'hm_peek') return <HypermnesiaPeekScreen />;
    if (route === 'duality_tx') return <DualityTransmitter />;
    if (route === 'voice_spectator') return <MagicVoiceVanishSpectator />;
    if (route === 'notes_spectator') return <MagicVoiceNotesSpectator />;
    if (route === 'notecast_spectator') return <NoteCastSpectator />;
    if (route === 'inkpaper_spectator') return <InkPaperSpectator />;
    if (route === 'stranger_spectator') {
      return (
        <MagicStrangerSpectator
          onOpenStudio={() => navigate('/stranger')}
          onBackToLauncher={() => navigate('/')}
        />
      );
    }
    return (
      <StrangerDoodlePad
        onBackToLauncher={() => navigate('/')}
        onOpenDialer={() => navigate('/call')}
      />
    );
  }

  return (
    <AdminAuthGate>
      {({ onLogout, onOpenChangeLogin }) => {
        if (route === 'vesper_studio') {
          return (
            <VesperMagicianStudio
              onBackToLauncher={() => navigate('/')}
              onNavigate={navigate}
            />
          );
        }

        if (route === 'vesper_peek') {
          return <VesperDisguisePeek onOpenStudio={() => navigate('/vesper')} />;
        }

        if (route === 'vesper_inception') {
          return <VesperInceptionReveal onBack={() => navigate('/vesper')} />;
        }

        if (route === 'vesper_focus') {
          return <VesperFocusReveal onBack={() => navigate('/vesper')} />;
        }

        if (route === 'vesper_cognito') {
          return <VesperCognitoReveal onBack={() => navigate('/vesper')} />;
        }

        if (route === 'vesper_radio') {
          return <VesperFmRadioReveal onBack={() => navigate('/vesper')} />;
        }

        if (route === 'air_studio') {
          return <MagicAirStudio onBackToLauncher={() => navigate('/')} onNavigate={navigate} />;
        }

        if (route === 'notecast_magician') {
          return <NoteCastMagician onBackToLauncher={() => navigate('/')} />;
        }

        if (route === 'inkpaper_magician') {
          return <InkPaperMagician onBackToLauncher={() => navigate('/')} />;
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

        if (route === 'duality_player') {
          return <DualityVideoPlayer onBackToLauncher={() => navigate('/')} />;
        }

        if (route === 'voice_magician') {
          return <MagicVoiceVanishMagician onBackToLauncher={() => navigate('/')} />;
        }

        if (route === 'notes_magician') {
          return <MagicVoiceNotesMagician onBackToLauncher={() => navigate('/')} />;
        }

        if (route === 'stranger_cue') {
          return <StrangerCueScreen />;
        }

        if (route === 'stranger_magician') {
          return <MagicStrangerMagician onBackToLauncher={() => navigate('/')} />;
        }

        return (
          <TrickLauncherHome
            onLogout={onLogout}
            onOpenChangeLogin={onOpenChangeLogin}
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
                  : trick === 'vesper'
                  ? '/vesper'
                  : trick === 'vesper_stats'
                  ? '/stats'
                  : trick === 'vesper_deck'
                  ? '/vdeck'
                  : trick === 'vesper_radio'
                  ? '/vesper/radio'
                  : trick === 'air_studio'
                  ? '/magic-air'
                  : trick === 'air_spectator'
                  ? '/air'
                  : trick === 'notecast_studio'
                  ? '/notecast'
                  : trick === 'notecast_spectator'
                  ? '/nc'
                  : trick === 'inkpaper_studio'
                  ? '/inkpad'
                  : trick === 'inkpaper_spectator'
                  ? '/ip'
                  : '/video'
              )
            }
          />
        );
      }}
    </AdminAuthGate>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MagicSuiteRouter />
    </ErrorBoundary>
  );
}
