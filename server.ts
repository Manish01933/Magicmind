import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, type WebSocket } from 'ws';
import { RealtimeMagicEngine } from './src/server/realtimeEngine.ts';
import { RemoteFlashEngine } from './src/server/remoteFlashEngine.ts';
import {
  SyncRevealHub,
  type AmazonRegion,
  type BrowserTheme,
  type NumberForceConfig,
  type SpectatorLookMode,
  type SyncRevealTargetMode,
} from './src/server/syncRevealHub.ts';
import {
  CalcTeleportHub,
  type CalcConfig,
  type CalcTheme,
  type CalcThrowDirection,
} from './src/server/calcTeleportHub.ts';
import {
  DeckTeleportHub,
  type CardRank,
  type CardSuit,
  type DeckConfig,
  type DeckThrowDirection,
} from './src/server/deckTeleportHub.ts';
import { ComboTeleportHub } from './src/server/comboTeleportHub.ts';
import { HypermnesiaHub, type HypermnesiaConfig } from './src/server/hypermnesiaHub.ts';
import {
  DualityHub,
  type DualityConfig,
  type DualityPlaybackCommand,
  type DualityPredictionMode,
  type DualityStroke,
  type DualityThrowDirection,
} from './src/server/dualityHub.ts';
import { VoiceVanishHub, type VoiceVanishConfig } from './src/server/voiceVanishHub.ts';
import { VoiceNotesHub, type VoiceNotesConfig } from './src/server/voiceNotesHub.ts';
import { StrangerHub, type StrangerConfig } from './src/server/strangerHub.ts';
import { MasterLinkHub } from './src/server/masterLinkHub.ts';
import { VesperHub, type VesperConfig } from './src/server/vesperHub.ts';
import { MagicAirHub, type MagicAirConfig } from './src/server/magicAirHub.ts';
import { NoteCastHub, type NoteCastConfig } from './src/server/noteCastHub.ts';
import { InkPaperHub, type InkPaperConfig, type InkPaperSlotNumber } from './src/server/inkPaperHub.ts';
import { AdminAuthManager } from './src/server/adminAuth.ts';
import { recognizeDoodleImage } from './src/server/doodleVision.ts';
import { synthesizeHumanSpeech } from './src/server/humanTts.ts';
import { getAiProviderStatus } from './src/server/openRouterService.ts';
import type { FlashlightHardwareCapability, FlashlightLiveState, RemoteActionType } from './src/types/remoteFlash.ts';
import {
  lookupAmazonProduct,
  lookupWikipediaArticle,
  searchDictionary,
  searchImages,
  searchLocations,
  searchVideos,
  searchWeb,
} from './src/server/searchService.ts';
import type { SyncRevealMode, SyncRevealPayload } from './src/types/magic.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const IS_PROD = process.env.NODE_ENV === 'production';
const envPort = Number(process.env.PORT);
const nginxPort = Number(process.env.NGINX_PORT);
const PORT =
  !IS_PROD && envPort && nginxPort && envPort === nginxPort
    ? Number(process.env.DEFAULT_APP_PORT) || 3000
    : envPort || Number(process.env.DEFAULT_APP_PORT) || 3000;

// Lightweight sliding-window rate limiter per IP
interface RateBucket {
  count: number;
  resetAt: number;
}
const rateMap = new Map<string, RateBucket>();

function rateLimit(maxRequests: number, windowMs: number) {
  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${req.path}:${ip}`;
    const now = Date.now();
    const bucket = rateMap.get(key);
    if (!bucket || now > bucket.resetAt) {
      rateMap.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    if (bucket.count >= maxRequests) {
      return res.status(429).json({ error: 'Rate limit exceeded. Please pause briefly.' });
    }
    bucket.count += 1;
    return next();
  };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use((req, res, next) => {
    if (req.path.startsWith('/api/inkpaper/photo') && req.method === 'POST') {
      return express.json({ limit: '8mb' })(req, res, next);
    }
    return express.json({ limit: '512kb' })(req, res, next);
  });

  const engine = new RealtimeMagicEngine();
  const remoteEngine = new RemoteFlashEngine();
  const syncHub = new SyncRevealHub();
  const calcHub = new CalcTeleportHub();
  const deckHub = new DeckTeleportHub();
  const comboHub = new ComboTeleportHub(calcHub, deckHub);
  const hmHub = new HypermnesiaHub();
  const dualityHub = new DualityHub();
  const voiceHub = new VoiceVanishHub();
  const voiceNotesHub = new VoiceNotesHub();
  const strangerHub = new StrangerHub();
  const masterHub = new MasterLinkHub();
  const vesperHub = new VesperHub();
  const magicAirHub = new MagicAirHub();
  const airConfigPath = path.join(process.cwd(), 'data', 'magic-air-config.json');
  try {
    if (fs.existsSync(airConfigPath)) {
      const savedAirCfg = JSON.parse(fs.readFileSync(airConfigPath, 'utf8')) as Partial<MagicAirConfig>;
      magicAirHub.hydrateConfig(savedAirCfg);
    }
  } catch {
    // ignore invalid/missing config file
  }
  magicAirHub.setPersistHandler((cfg) => {
    try {
      fs.mkdirSync(path.dirname(airConfigPath), { recursive: true });
      fs.writeFileSync(airConfigPath, JSON.stringify(cfg, null, 2), 'utf8');
    } catch {
      // ignore read-only disk
    }
  });

  const notesConfigPath = path.join(process.cwd(), 'data', 'voice-notes-config.json');
  try {
    if (fs.existsSync(notesConfigPath)) {
      const savedNotesCfg = JSON.parse(fs.readFileSync(notesConfigPath, 'utf8')) as Partial<VoiceNotesConfig>;
      voiceNotesHub.hydrateConfig(savedNotesCfg);
    }
  } catch {
    // ignore invalid/missing config file
  }
  voiceNotesHub.setPersistHandler((cfg) => {
    try {
      fs.mkdirSync(path.dirname(notesConfigPath), { recursive: true });
      fs.writeFileSync(notesConfigPath, JSON.stringify(cfg, null, 2), 'utf8');
    } catch {
      // ignore read-only disk
    }
  });

  const noteCastHub = new NoteCastHub();
  const noteCastConfigPath = path.join(process.cwd(), 'data', 'notecast-config.json');
  try {
    if (fs.existsSync(noteCastConfigPath)) {
      const savedNoteCastCfg = JSON.parse(
        fs.readFileSync(noteCastConfigPath, 'utf8')
      ) as Partial<NoteCastConfig>;
      noteCastHub.hydrateConfig(savedNoteCastCfg);
    }
  } catch {
    // ignore invalid/missing config file
  }
  noteCastHub.setPersistHandler((cfg) => {
    try {
      fs.mkdirSync(path.dirname(noteCastConfigPath), { recursive: true });
      fs.writeFileSync(noteCastConfigPath, JSON.stringify(cfg, null, 2), 'utf8');
    } catch {
      // ignore read-only disk
    }
  });

  const inkPaperConfigPath = path.join(process.cwd(), 'data', 'inkpaper-config.json');
  const getInkPaperSlotPhotoPath = (slot: InkPaperSlotNumber) =>
    path.join(process.cwd(), 'data', `inkpaper-photo-${slot}.jpg`);
  const defaultInkPaperSlotPngs: Partial<Record<InkPaperSlotNumber, string>> = {
    1: path.resolve(__dirname, 'public', 'assets', 'aistudio', 'file_00000000ed889208a01a460d979870ac_e327d55c.png'),
    2: path.resolve(__dirname, 'public', 'assets', 'aistudio', 'file_00000000fa5c9211a9cdb818f262c476_96ed33fd.png'),
    3: path.resolve(__dirname, 'public', 'assets', 'aistudio', 'file_00000000792892118d4fd6ba20eb373a_65f35307.png'),
    4: path.resolve(__dirname, 'public', 'assets', 'aistudio', 'file_000000008e409208b2502f9517238e77_386605b3.png'),
  };
  const inkPaperHub = new InkPaperHub({
    onConfigChange: (cfg) => {
      try {
        fs.mkdirSync(path.dirname(inkPaperConfigPath), { recursive: true });
        fs.writeFileSync(inkPaperConfigPath, JSON.stringify(cfg, null, 2), 'utf8');
      } catch {
        // ignore read-only disk
      }
    },
  });
  try {
    const hasSavedCfg = fs.existsSync(inkPaperConfigPath);
    const savedInkPaperCfg = hasSavedCfg
      ? (JSON.parse(fs.readFileSync(inkPaperConfigPath, 'utf8')) as Partial<InkPaperConfig>)
      : {};
    inkPaperHub.hydrateConfig(savedInkPaperCfg, (slot) =>
      fs.existsSync(getInkPaperSlotPhotoPath(slot))
    );
  } catch {
    // ignore invalid/missing config file
  }

  const adminAuth = new AdminAuthManager(process.cwd());

  const runDoodleVisionAsync = (
    doodleSnapshot: { imageDataUrl: string; writtenText: string; updatedAt: number; trigger: 'draw' | 'text' | 'erase' },
    bypassCache = false
  ) => {
    if (!doodleSnapshot.imageDataUrl) return;
    void recognizeDoodleImage(
      doodleSnapshot.imageDataUrl,
      doodleSnapshot.writtenText,
      bypassCache
    )
      .then((vision) => {
        const updated = voiceNotesHub.updateDoodleRecognition({
          updatedAt: doodleSnapshot.updatedAt,
          ok: vision.ok,
          exactValue: vision.exactValue,
          kind: vision.kind,
          color: vision.color,
          provider: vision.provider,
          error: vision.error,
          trigger: doodleSnapshot.trigger,
        });
        if (updated.event?.text) {
          magicAirHub.pushEvent({
            kind: updated.event.trigger === 'erase' ? 'erase_reveal' : 'doodle_reveal',
            value: updated.event.text,
            rawDetail: updated.event.rawDetail ? `Doodle AI · ${updated.event.rawDetail}` : 'Doodle AI',
          });
        }
      })
      .catch(() => {
        voiceNotesHub.updateDoodleRecognition({
          updatedAt: doodleSnapshot.updatedAt,
          ok: false,
          exactValue: '',
          kind: 'drawing',
          color: '',
          provider: 'none',
          error: 'Vision lookup failed',
          trigger: doodleSnapshot.trigger,
        });
      });
  };

  // Health endpoint
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, timestamp: Date.now() });
  });

  // Licence key authentication endpoints (protects m01.in launcher & magician studio routes)
  app.get('/api/admin/status', (req, res) => {
    const session = adminAuth.getAuthenticatedSession(req);
    res.json({
      configured: adminAuth.isConfigured(),
      setupRequired: adminAuth.isSetupRequired(),
      envManaged: adminAuth.isEnvManaged(),
      authenticated: Boolean(session),
    });
  });

  app.post('/api/admin/setup', rateLimit(10, 60_000), (req, res) => {
    if (!adminAuth.verifyCsrf(req)) {
      return res.status(403).json({ ok: false, error: 'Request verification failed.' });
    }
    const { licenseKey, remember } = (req.body || {}) as {
      licenseKey?: unknown;
      remember?: unknown;
    };
    const result = adminAuth.setupFirstLicenseKey(String(licenseKey || ''));
    if (!result.ok) {
      return res.status(400).json({ ok: false, error: result.error || 'Could not save licence key.' });
    }
    const keepSignedIn = Boolean(remember);
    const token = adminAuth.createSessionToken(keepSignedIn);
    adminAuth.setSessionCookie(req, res, token, keepSignedIn);
    return res.json({ ok: true, token });
  });

  app.post('/api/admin/login', rateLimit(10, 60_000), (req, res) => {
    if (!adminAuth.verifyCsrf(req)) {
      return res.status(403).json({ ok: false, error: 'Request verification failed.' });
    }
    if (adminAuth.isSetupRequired()) {
      return res.status(409).json({ ok: false, error: 'Licence key setup is required first.' });
    }
    const { licenseKey, remember } = (req.body || {}) as {
      licenseKey?: unknown;
      remember?: unknown;
    };
    const result = adminAuth.verifyLicenseKey(String(licenseKey || ''));
    if (!result.ok) {
      return res.status(401).json({ ok: false, error: 'Invalid licence key.' });
    }
    const keepSignedIn = Boolean(remember);
    const token = adminAuth.createSessionToken(keepSignedIn);
    adminAuth.setSessionCookie(req, res, token, keepSignedIn);
    return res.json({ ok: true, token });
  });

  app.post('/api/admin/logout', (req, res) => {
    if (!adminAuth.verifyCsrf(req)) {
      return res.status(403).json({ ok: false, error: 'Request verification failed.' });
    }
    adminAuth.clearSessionCookie(req, res);
    return res.json({ ok: true });
  });

  app.post('/api/admin/change-credentials', rateLimit(10, 60_000), (req, res) => {
    if (!adminAuth.verifyCsrf(req)) {
      return res.status(403).json({ ok: false, error: 'Request verification failed.' });
    }
    const session = adminAuth.getAuthenticatedSession(req);
    if (!session) {
      return res.status(401).json({ ok: false, error: 'Please unlock with your licence key first.' });
    }
    const { currentKey, newKey, remember } = (req.body || {}) as {
      currentKey?: unknown;
      newKey?: unknown;
      remember?: unknown;
    };
    const result = adminAuth.changeLicenseKey(String(currentKey || ''), String(newKey || ''));
    if (!result.ok) {
      return res.status(400).json({ ok: false, error: result.error || 'Could not update licence key.' });
    }
    const keepSignedIn = remember === undefined ? Boolean(session.rem) : Boolean(remember);
    const token = adminAuth.createSessionToken(keepSignedIn);
    adminAuth.setSessionCookie(req, res, token, keepSignedIn);
    return res.json({ ok: true, token });
  });

  // Safe AI provider status (never returns any API keys)
  app.get('/api/ai/status', (_req, res) => {
    res.json(getAiProviderStatus());
  });

  // Dynamic vanish sound effect route (serves src/dragon.mp3 or src/dragon.mp3.mp3)
  app.get(['/dragon.mp3', '/dragon.mp3.mp3', '/src/dragon.mp3', '/assets/dragon.mp3'], (_req, res) => {
    const candidates = [
      path.resolve(__dirname, 'src/dragon.mp3.mp3'),
      path.resolve(__dirname, 'src/dragon.mp3'),
      path.resolve(__dirname, 'src/assets/dragon.mp3.mp3'),
      path.resolve(__dirname, 'src/assets/dragon.mp3'),
      path.resolve(__dirname, 'public/dragon.mp3.mp3'),
      path.resolve(__dirname, 'public/dragon.mp3'),
      path.resolve(__dirname, 'dist/dragon.mp3.mp3'),
      path.resolve(__dirname, 'dist/dragon.mp3'),
    ];
    for (const candidate of candidates) {
      try {
        if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
          res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
          res.type('audio/mpeg');
          return res.sendFile(candidate);
        }
      } catch {
        // try next candidate
      }
    }
    return res.status(404).json({ error: 'dragon.mp3 not found in src/' });
  });

  // Self-destroying service worker to evict any previously cached old PWA version
  app.get(['/sw.js', '/registerSW.js'], (_req, res) => {
    res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.send(`
self.addEventListener('install', () => { self.skipWaiting(); });
self.addEventListener('activate', (event) => {
  event.waitUntil(
    self.caches.keys()
      .then((keys) => Promise.all(keys.map((k) => self.caches.delete(k))))
      .then(() => self.registration.unregister())
      .then(() => self.clients.matchAll({ type: 'window' }))
      .then((clients) => {
        clients.forEach((client) => {
          if ('navigate' in client) client.navigate(client.url);
        });
      })
  );
});
`);
  });

  // Ensure HTML entry routes (/, /web, /calc, /deck, /s, /m, /c, /d) and sync APIs never cache in browser
  app.use((req, res, next) => {
    const p = req.path.toLowerCase().replace(/\/+$/, '') || '/';
    // Only lock no-store on HTML navigations & live sync APIs, allow hashed /assets/* to cache normally
    if (
      p === '/' ||
      p === '/web' ||
      p === '/calc' ||
      p === '/deck' ||
      p === '/combo' ||
      p === '/contacts' ||
      p === '/video' ||
      p === '/voice' ||
      p === '/notes' ||
      p === '/stranger' ||
      p === '/call' ||
      p === '/doodle' ||
      p === '/sc' ||
      p === '/s' ||
      p === '/m' ||
      p === '/c' ||
      p === '/d' ||
      p === '/x' ||
      p === '/p' ||
      p === '/t' ||
      p === '/v' ||
      p === '/n' ||
      p === '/go' ||
      p === '/vesper' ||
      p.startsWith('/vesper/') ||
      p === '/stats' ||
      p.startsWith('/stats/') ||
      p === '/g' ||
      p === '/vdeck' ||
      p.startsWith('/vdeck/') ||
      p === '/vp' ||
      p === '/air' ||
      p.startsWith('/air/') ||
      p === '/magic-air' ||
      p === '/notecast' ||
      p === '/nc' ||
      p === '/inkpad' ||
      p === '/ip' ||
      p.startsWith('/api/sync') ||
      p.startsWith('/api/calc') ||
      p.startsWith('/api/deck') ||
      p.startsWith('/api/combo') ||
      p.startsWith('/api/hm') ||
      p.startsWith('/api/duality') ||
      p.startsWith('/api/voice') ||
      p.startsWith('/api/notes') ||
      p.startsWith('/api/notecast') ||
      p.startsWith('/api/inkpaper') ||
      p.startsWith('/api/stranger') ||
      p.startsWith('/api/master') ||
      p.startsWith('/api/vesper') ||
      p.startsWith('/api/air') ||
      p.startsWith('/api/admin')
    ) {
      const origSetHeader = res.setHeader.bind(res);
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
      res.setHeader('Referrer-Policy', 'no-referrer');
      res.setHeader = ((name: string, value: number | string | readonly string[]) => {
        if (name.toLowerCase() === 'cache-control') {
          return origSetHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
        }
        return origSetHeader(name, value);
      }) as typeof res.setHeader;
    }
    next();
  });

  // ---------------------------------------------------------------------------
  // SYNCREVEAL — DIRECT ZERO-FRICTION REAL REDIRECT APIs
  // ---------------------------------------------------------------------------
  app.get('/api/sync/state', (_req, res) => {
    return res.json(syncHub.getPublicState());
  });

  app.post('/api/sync/config', rateLimit(120, 60_000), (req, res) => {
    const body = req.body || {};
    const state = syncHub.updateConfig({
      armed: typeof body.armed === 'boolean' ? body.armed : undefined,
      aiSmartFix: typeof body.aiSmartFix === 'boolean' ? body.aiSmartFix : undefined,
      mode: typeof body.mode === 'string' ? (body.mode as SyncRevealTargetMode) : undefined,
      amazonRegion: typeof body.amazonRegion === 'string' ? (body.amazonRegion as AmazonRegion) : undefined,
      spectatorLook: typeof body.spectatorLook === 'string' ? (body.spectatorLook as SpectatorLookMode) : undefined,
      browserTheme: typeof body.browserTheme === 'string' ? (body.browserTheme as BrowserTheme) : undefined,
      numberForce:
        body.numberForce && typeof body.numberForce === 'object'
          ? (body.numberForce as Partial<NumberForceConfig>)
          : undefined,
    });
    return res.json(state);
  });

  app.post('/api/sync/trigger', rateLimit(120, 60_000), async (req, res) => {
    const body = req.body || {};
    const query = String(body.query || '').trim();
    if (!query) {
      return res.status(400).json({ error: 'Query is required.' });
    }
    const result = await syncHub.triggerPrediction({
      mode: typeof body.mode === 'string' ? (body.mode as SyncRevealTargetMode) : undefined,
      query,
      amazonRegion: typeof body.amazonRegion === 'string' ? (body.amazonRegion as AmazonRegion) : undefined,
    });
    return res.json({
      trigger: result?.trigger ?? null,
      localTargetUrl: result?.localTargetUrl ?? result?.trigger?.targetUrl ?? null,
      state: syncHub.getPublicState(),
    });
  });

  app.get('/api/sync/poll', rateLimit(240, 60_000), (req, res) => {
    const rawSince = Number(req.query.since);
    const since = Number.isFinite(rawSince) && rawSince > 0 ? rawSince : 0;
    const result = syncHub.pollForSpectator(since);
    if (result.redirect) {
      syncHub.markDeliveredByPoll(result.redirect.id);
    }
    return res.json(result);
  });

  app.post('/api/sync/clear', (_req, res) => {
    return res.json(syncHub.clearHistory());
  });

  app.post('/api/sync/lock', rateLimit(120, 60_000), (req, res) => {
    const locked = typeof req.body?.locked === 'boolean' ? req.body.locked : true;
    return res.json(syncHub.setRoutineLocked(locked));
  });

  // ---------------------------------------------------------------------------
  // MAGIC CALCULATOR TELEPORTATION & SHATTER APIs (/calc <-> /c)
  // ---------------------------------------------------------------------------
  app.get('/api/calc/state', (_req, res) => {
    return res.json(calcHub.getPublicState());
  });

  app.post('/api/calc/config', rateLimit(120, 60_000), (req, res) => {
    const body = (req.body || {}) as Partial<CalcConfig>;
    return res.json(calcHub.updateConfig(body));
  });

  app.post('/api/calc/mirror', rateLimit(240, 60_000), (req, res) => {
    const body = req.body || {};
    calcHub.broadcastMirror({
      value: String(body.value ?? '0'),
      expression: typeof body.expression === 'string' ? body.expression : '',
    });
    return res.json({ ok: true });
  });

  app.post('/api/calc/teleport', rateLimit(120, 60_000), (req, res) => {
    const body = req.body || {};
    const value = String(body.value ?? '0').trim();
    const result = calcHub.triggerTeleport({
      value,
      expression: typeof body.expression === 'string' ? body.expression : '',
      revealType: body.revealType === 'message' ? 'message' : body.revealType === 'number' ? 'number' : undefined,
      theme: typeof body.theme === 'string' ? (body.theme as CalcTheme) : undefined,
      throwDirection:
        typeof body.throwDirection === 'string'
          ? (body.throwDirection as CalcThrowDirection)
          : undefined,
    });
    return res.json(result);
  });

  app.post('/api/calc/shatter', rateLimit(120, 60_000), (_req, res) => {
    return res.json(calcHub.triggerShatter());
  });

  app.post('/api/calc/vanished', rateLimit(120, 60_000), (_req, res) => {
    return res.json(calcHub.markSpectatorVanished());
  });

  app.post('/api/calc/reset', rateLimit(120, 60_000), (_req, res) => {
    return res.json(calcHub.resetRoutine());
  });

  app.post('/api/calc/lock', rateLimit(120, 60_000), (req, res) => {
    const locked = typeof req.body?.locked === 'boolean' ? req.body.locked : true;
    return res.json(calcHub.setRoutineLocked(locked));
  });

  app.get('/api/calc/poll', rateLimit(240, 60_000), (req, res) => {
    const since = Number(req.query.since) || Date.now();
    return res.json(calcHub.pollForSpectator(since));
  });

  // ---------------------------------------------------------------------------
  // BICYCLE CARD DECK TELEPORTATION & SHATTER APIs (/deck <-> /d)
  // ---------------------------------------------------------------------------
  app.get('/api/deck/state', (_req, res) => {
    return res.json(deckHub.getPublicState());
  });

  app.post('/api/deck/config', rateLimit(120, 60_000), (req, res) => {
    const body = (req.body || {}) as Partial<DeckConfig>;
    return res.json(deckHub.updateConfig(body));
  });

  app.post('/api/deck/teleport', rateLimit(120, 60_000), (req, res) => {
    const body = req.body || {};
    const result = deckHub.triggerTeleport({
      eventId: typeof body.eventId === 'string' ? body.eventId : undefined,
      rank: typeof body.rank === 'string' ? (body.rank as CardRank) : undefined,
      suit: typeof body.suit === 'string' ? (body.suit as CardSuit) : undefined,
      throwDirection:
        typeof body.throwDirection === 'string'
          ? (body.throwDirection as DeckThrowDirection)
          : undefined,
    });
    return res.json(result);
  });

  app.post('/api/deck/revealed', rateLimit(120, 60_000), (_req, res) => {
    return res.json(deckHub.markSpectatorRevealed());
  });

  app.post('/api/deck/shatter', rateLimit(120, 60_000), (_req, res) => {
    return res.json(deckHub.triggerShatter());
  });

  app.post('/api/deck/vanished', rateLimit(120, 60_000), (_req, res) => {
    return res.json(deckHub.markSpectatorVanished());
  });

  app.post('/api/deck/reset', rateLimit(120, 60_000), (_req, res) => {
    return res.json(deckHub.resetRoutine());
  });

  app.post('/api/deck/lock', rateLimit(120, 60_000), (req, res) => {
    const locked = typeof req.body?.locked === 'boolean' ? req.body.locked : true;
    return res.json(deckHub.setRoutineLocked(locked));
  });

  app.get('/api/deck/poll', rateLimit(240, 60_000), (req, res) => {
    const since = Number(req.query.since) || Date.now();
    return res.json(deckHub.pollForSpectator(since));
  });

  // ---------------------------------------------------------------------------
  // COMBINED CALCULATOR + CARD ROUTINE APIs (/combo <-> /x)
  // ---------------------------------------------------------------------------
  app.get('/api/combo/state', (_req, res) => {
    return res.json(comboHub.getPublicState());
  });

  app.post('/api/combo/config', rateLimit(120, 60_000), (req, res) => {
    const body = (req.body || {}) as { calc?: Partial<CalcConfig>; deck?: Partial<DeckConfig> };
    return res.json(comboHub.updateConfig({ calc: body.calc, deck: body.deck }));
  });

  app.post('/api/combo/teleport-calc', rateLimit(120, 60_000), (req, res) => {
    const body = req.body || {};
    const value = String(body.value ?? '0').trim();
    const result = comboHub.triggerCalcTeleport({
      eventId: typeof body.eventId === 'string' ? body.eventId : undefined,
      value,
      expression: typeof body.expression === 'string' ? body.expression : '',
      theme: typeof body.theme === 'string' ? (body.theme as CalcTheme) : undefined,
      throwDirection:
        typeof body.throwDirection === 'string'
          ? (body.throwDirection as CalcThrowDirection)
          : undefined,
    });
    return res.json(result);
  });

  app.post('/api/combo/shatter-calc', rateLimit(120, 60_000), (_req, res) => {
    return res.json(comboHub.triggerCalcShatter());
  });

  app.post('/api/combo/calc-vanished', rateLimit(120, 60_000), (_req, res) => {
    return res.json(comboHub.markCalcVanished());
  });

  app.post('/api/combo/activate-card', rateLimit(120, 60_000), (_req, res) => {
    return res.json(comboHub.activateCardPhase());
  });

  app.post('/api/combo/teleport-card', rateLimit(120, 60_000), (req, res) => {
    const body = req.body || {};
    const result = comboHub.triggerCardTeleport({
      eventId: typeof body.eventId === 'string' ? body.eventId : undefined,
      rank: typeof body.rank === 'string' ? (body.rank as CardRank) : undefined,
      suit: typeof body.suit === 'string' ? (body.suit as CardSuit) : undefined,
      throwDirection:
        typeof body.throwDirection === 'string'
          ? (body.throwDirection as DeckThrowDirection)
          : undefined,
    });
    return res.json(result);
  });

  app.post('/api/combo/card-revealed', rateLimit(120, 60_000), (_req, res) => {
    return res.json(comboHub.markCardRevealed());
  });

  app.post('/api/combo/shatter-card', rateLimit(120, 60_000), (_req, res) => {
    return res.json(comboHub.triggerCardShatter());
  });

  app.post('/api/combo/card-vanished', rateLimit(120, 60_000), (_req, res) => {
    return res.json(comboHub.markCardVanished());
  });

  app.post('/api/combo/reset', rateLimit(120, 60_000), (_req, res) => {
    return res.json(comboHub.resetRoutine());
  });

  app.post('/api/combo/lock', rateLimit(120, 60_000), (req, res) => {
    const locked = typeof req.body?.locked === 'boolean' ? req.body.locked : true;
    return res.json(comboHub.setRoutineLocked(locked));
  });

  app.get('/api/combo/poll', rateLimit(240, 60_000), (req, res) => {
    const parsed = Number(req.query.since);
    const since = Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
    return res.json(comboHub.pollForSpectator(since));
  });

  // ---------------------------------------------------------------------------
  // HYPERMNESIA CONTACTS MEMORY REVEAL APIs (/contacts <-> /p)
  // ---------------------------------------------------------------------------
  app.get('/api/hm/state', (_req, res) => {
    return res.json(hmHub.getPublicState());
  });

  app.get('/api/hm/peek', rateLimit(240, 60_000), (_req, res) => {
    return res.json(hmHub.getPeekState());
  });

  app.post('/api/hm/config', rateLimit(120, 60_000), (req, res) => {
    const body = (req.body || {}) as Partial<HypermnesiaConfig>;
    return res.json(hmHub.updateConfig(body));
  });

  app.post('/api/hm/contacts/import', rateLimit(60, 60_000), (req, res) => {
    const list = Array.isArray(req.body?.contacts) ? req.body.contacts : [];
    return res.json(hmHub.replaceContacts(list));
  });

  app.post('/api/hm/contacts/upsert', rateLimit(120, 60_000), (req, res) => {
    return res.json(hmHub.addOrUpdateContact(req.body?.contact));
  });

  app.delete('/api/hm/contacts/:id', rateLimit(120, 60_000), (req, res) => {
    return res.json(hmHub.deleteContact(req.params.id));
  });

  app.post('/api/hm/contacts/reset', rateLimit(60, 60_000), (_req, res) => {
    return res.json(hmHub.resetDefaultContacts());
  });

  app.post('/api/hm/select', rateLimit(180, 60_000), (req, res) => {
    const body = req.body || {};
    const tappedContactId = String(body.tappedContactId || '');
    const searchQuery = typeof body.searchQuery === 'string' ? body.searchQuery : undefined;
    const overrideForce = typeof body.overrideForce === 'boolean' ? body.overrideForce : false;
    return res.json(hmHub.recordContactSelection({ tappedContactId, searchQuery, overrideForce }));
  });

  app.post('/api/hm/search', rateLimit(240, 60_000), (req, res) => {
    hmHub.updateLiveSearch(String(req.body?.query || ''));
    return res.json({ ok: true });
  });

  app.post('/api/hm/lock', rateLimit(120, 60_000), (req, res) => {
    const locked = typeof req.body?.locked === 'boolean' ? req.body.locked : true;
    return res.json(hmHub.setRoutineLocked(locked));
  });

  app.post('/api/hm/reset', rateLimit(120, 60_000), (_req, res) => {
    return res.json(hmHub.resetSession());
  });

  // ---------------------------------------------------------------------------
  // DUALITY VIDEO PREDICTION APIs (/video <-> /t)
  // ---------------------------------------------------------------------------
  app.get('/api/duality/state', (_req, res) => {
    return res.json(dualityHub.getPublicState());
  });

  app.post('/api/duality/config', rateLimit(120, 60_000), (req, res) => {
    const body = (req.body || {}) as Partial<DualityConfig>;
    return res.json(dualityHub.updateConfig(body));
  });

  app.post('/api/duality/predict', rateLimit(600, 60_000), (req, res) => {
    const body = req.body || {};
    return res.json(
      dualityHub.pushPrediction({
        text: typeof body.text === 'string' ? body.text : undefined,
        subtext: typeof body.subtext === 'string' ? body.subtext : undefined,
        mode: typeof body.mode === 'string' ? (body.mode as DualityPredictionMode) : undefined,
        strokes: Array.isArray(body.strokes) ? (body.strokes as DualityStroke[]) : undefined,
        recordHistory: typeof body.recordHistory === 'boolean' ? body.recordHistory : true,
        originId: typeof body.originId === 'string' ? body.originId : undefined,
      })
    );
  });

  app.post('/api/duality/playback', rateLimit(180, 60_000), (req, res) => {
    const body = req.body || {};
    const action = String(body.action || 'play') as DualityPlaybackCommand['action'];
    const timeSec = typeof body.timeSec === 'number' ? body.timeSec : undefined;
    return res.json(dualityHub.issuePlaybackCommand(action, timeSec));
  });

  app.post('/api/duality/lock', rateLimit(120, 60_000), (req, res) => {
    const locked = typeof req.body?.locked === 'boolean' ? req.body.locked : true;
    return res.json(dualityHub.setRoutineLocked(locked));
  });

  app.post('/api/duality/teleport', rateLimit(120, 60_000), (req, res) => {
    const body = req.body || {};
    return res.json(
      dualityHub.triggerTeleport({
        eventId: typeof body.eventId === 'string' ? body.eventId : undefined,
        throwDirection:
          typeof body.throwDirection === 'string'
            ? (body.throwDirection as DualityThrowDirection)
            : undefined,
      })
    );
  });

  app.post('/api/duality/shatter', rateLimit(120, 60_000), (_req, res) => {
    return res.json(dualityHub.triggerShatter());
  });

  app.post('/api/duality/vanished', rateLimit(120, 60_000), (_req, res) => {
    return res.json(dualityHub.markSpectatorVanished());
  });

  app.post('/api/duality/reset', rateLimit(120, 60_000), (_req, res) => {
    return res.json(dualityHub.resetSession());
  });

  // ---------------------------------------------------------------------------
  // MAGICAL VOICE VANISH NUMBER APIs (/voice <-> /v)
  // ---------------------------------------------------------------------------
  app.get('/api/voice/state', (_req, res) => {
    return res.json(voiceHub.getPublicState());
  });

  app.post('/api/voice/config', rateLimit(120, 60_000), (req, res) => {
    const body = (req.body || {}) as Partial<VoiceVanishConfig>;
    return res.json(voiceHub.updateConfig(body));
  });

  app.post('/api/voice/draft', rateLimit(240, 60_000), (req, res) => {
    const numbers = Array.isArray(req.body?.numbers) ? req.body.numbers : [];
    return res.json(voiceHub.updateDraftNumbers(numbers));
  });

  app.get('/api/voice/trigger-info', rateLimit(60, 60_000), (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    return res.json({
      triggerKey: voiceHub.getTriggerKey(),
      fixedByEnv: voiceHub.isTriggerKeyFixedByEnv(),
      draftNumbers: voiceHub.getPublicState().draftNumbers,
    });
  });

  app.post('/api/voice/trigger-rotate', rateLimit(20, 60_000), (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    return res.json({
      triggerKey: voiceHub.rotateTriggerKey(),
      fixedByEnv: voiceHub.isTriggerKeyFixedByEnv(),
    });
  });

  const handleVoiceRemoteTrigger = (req: express.Request, res: express.Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const providedKey = req.query.key || req.get('x-trigger-key') || req.body?.key;
    if (!voiceHub.verifyTriggerKey(providedKey)) {
      return res.status(403).json({ ok: false, error: 'Invalid trigger key' });
    }
    const rawOverride =
      typeof req.query.numbers === 'string' && req.query.numbers.trim()
        ? req.query.numbers.split(',')
        : Array.isArray(req.body?.numbers)
        ? req.body.numbers
        : undefined;
    const triggered = voiceHub.triggerFromRemote(rawOverride);
    return res.json({
      ok: true,
      triggered: true,
      usedDraft: triggered.usedDraft,
      numbers: triggered.session.numbers,
      deliveredCount: triggered.deliveredCount,
      eventId: triggered.session.eventId,
    });
  };

  app.get('/api/voice/trigger', rateLimit(30, 60_000), handleVoiceRemoteTrigger);
  app.post('/api/voice/trigger', rateLimit(30, 60_000), handleVoiceRemoteTrigger);

  app.post('/api/voice/activate', rateLimit(120, 60_000), (req, res) => {
    const numbers = Array.isArray(req.body?.numbers) ? req.body.numbers : [];
    return res.json(voiceHub.activateSequence(numbers));
  });

  app.post('/api/voice/vanished', rateLimit(120, 60_000), (_req, res) => {
    return res.json(voiceHub.markVanished());
  });

  app.post('/api/voice/reset', rateLimit(120, 60_000), (_req, res) => {
    return res.json(voiceHub.resetRoutine());
  });

  app.post('/api/voice/lock', rateLimit(120, 60_000), (req, res) => {
    const locked = typeof req.body?.locked === 'boolean' ? req.body.locked : true;
    return res.json(voiceHub.setRoutineLocked(locked));
  });

  app.get('/api/voice/poll', rateLimit(240, 60_000), (req, res) => {
    const since = Number(req.query.since) || Date.now();
    return res.json(voiceHub.pollForSpectator(since));
  });

  // ---------------------------------------------------------------------------
  // LIVE VOICE NOTEPAD APIs (/notes <-> /n)
  // ---------------------------------------------------------------------------
  app.get('/api/notes/state', (_req, res) => {
    return res.json(voiceNotesHub.getPublicState());
  });

  app.post('/api/notes/config', rateLimit(120, 60_000), (req, res) => {
    const body = (req.body || {}) as Partial<VoiceNotesConfig>;
    return res.json(voiceNotesHub.updateConfig(body));
  });

  app.post('/api/notes/listen', rateLimit(120, 60_000), (req, res) => {
    const typed = typeof req.body?.spectatorTyped === 'string' ? req.body.spectatorTyped : undefined;
    return res.json(voiceNotesHub.startListening(typed));
  });

  app.post('/api/notes/update', rateLimit(240, 60_000), (req, res) => {
    return res.json(
      voiceNotesHub.updateSpokenContent({
        lines: req.body?.lines,
        rawTranscript: req.body?.rawTranscript,
      })
    );
  });

  app.post('/api/notes/magician-note', rateLimit(240, 60_000), (req, res) => {
    return res.json(
      voiceNotesHub.updateMagicianTyped({
        title: req.body?.title,
        body: req.body?.body,
      })
    );
  });

  app.post('/api/notes/spectator-reveal', rateLimit(120, 60_000), (_req, res) => {
    return res.json(voiceNotesHub.revealFromSpectatorLongPress());
  });

  app.post('/api/notes/spectator-hide', rateLimit(120, 60_000), (_req, res) => {
    return res.json(voiceNotesHub.hideFromSpectatorLongPress());
  });

  app.post('/api/notes/spectator-typed', rateLimit(240, 60_000), (req, res) => {
    return res.json(voiceNotesHub.updateSpectatorTyped(req.body?.text));
  });

  app.post('/api/notes/reveal', rateLimit(120, 60_000), (req, res) => {
    return res.json(
      voiceNotesHub.revealNow({
        lines: req.body?.lines,
        rawTranscript: req.body?.rawTranscript,
      })
    );
  });

  app.post('/api/notes/vanished', rateLimit(120, 60_000), (_req, res) => {
    return res.json(voiceNotesHub.markVanished());
  });

  app.post('/api/notes/reset', rateLimit(120, 60_000), (_req, res) => {
    return res.json(voiceNotesHub.resetRoutine());
  });

  app.post('/api/notes/lock', rateLimit(120, 60_000), (req, res) => {
    const locked = typeof req.body?.locked === 'boolean' ? req.body.locked : true;
    return res.json(voiceNotesHub.setRoutineLocked(locked));
  });

  app.post('/api/notes/doodle', rateLimit(240, 60_000), (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const result = voiceNotesHub.pushDoodle(body);
    if (result.state.doodle?.imageDataUrl) {
      runDoodleVisionAsync({
        imageDataUrl: result.state.doodle.imageDataUrl,
        writtenText: result.state.doodle.writtenText,
        updatedAt: result.state.doodle.updatedAt,
        trigger: result.state.doodle.trigger,
      });
    } else if (result.event?.text) {
      magicAirHub.pushEvent({
        kind: result.event.trigger === 'erase' ? 'erase_reveal' : 'doodle_reveal',
        value: result.event.text,
        rawDetail: result.event.rawDetail ? `Doodle · ${result.event.rawDetail}` : 'Doodle',
      });
    }
    return res.json(result);
  });

  app.post('/api/notes/recognize', rateLimit(60, 60_000), async (_req, res) => {
    const current = voiceNotesHub.getPublicState().doodle;
    if (!current?.imageDataUrl) {
      return res.status(400).json({ ok: false, error: 'No doodle image captured yet.' });
    }
    const vision = await recognizeDoodleImage(current.imageDataUrl, current.writtenText, true);
    const updated = voiceNotesHub.updateDoodleRecognition({
      updatedAt: current.updatedAt,
      ok: vision.ok,
      exactValue: vision.exactValue,
      kind: vision.kind,
      color: vision.color,
      provider: vision.provider,
      error: vision.error,
      trigger: current.trigger,
    });
    return res.json({
      ok: vision.ok,
      vision,
      state: updated.state,
    });
  });

  app.post('/api/notes/doodle/clear', rateLimit(120, 60_000), (_req, res) => {
    return res.json(voiceNotesHub.clearDoodle());
  });

  app.get('/api/notes/poll', rateLimit(240, 60_000), (_req, res) => {
    return res.json(voiceNotesHub.pollForSpectator());
  });

  // =========================================================================
  // STRANGER DIALER APIs (/stranger <-> /call <-> /sc)
  // =========================================================================
  app.get('/api/stranger/state', (_req, res) => {
    return res.json(strangerHub.getPublicState());
  });

  app.post('/api/stranger/config', rateLimit(120, 60_000), (req, res) => {
    const body = req.body && typeof req.body === 'object' ? (req.body as Partial<StrangerConfig>) : {};
    return res.json(strangerHub.updateConfig(body));
  });

  app.post('/api/stranger/reveal', rateLimit(120, 60_000), (req, res) => {
    return res.json(
      strangerHub.setReveal({
        kind: req.body?.kind,
        label: req.body?.label,
        source: req.body?.source,
      })
    );
  });

  app.post('/api/stranger/doodle', rateLimit(180, 60_000), (req, res) => {
    return res.json(
      strangerHub.setDoodle({
        imageDataUrl: req.body?.imageDataUrl,
        strokesCount: req.body?.strokesCount,
        detectedLabel: req.body?.detectedLabel,
        customLabel: req.body?.customLabel,
      })
    );
  });

  app.post('/api/stranger/doodle/clear', rateLimit(120, 60_000), (_req, res) => {
    return res.json(strangerHub.clearDoodle());
  });

  app.post('/api/stranger/start-call', rateLimit(120, 60_000), (req, res) => {
    return res.json(
      strangerHub.startCall({
        dialedNumber: req.body?.dialedNumber,
        modeUsed: req.body?.modeUsed,
        strangerName: req.body?.strangerName,
        strangerPhone: req.body?.strangerPhone,
      })
    );
  });

  app.post('/api/stranger/call-status', rateLimit(120, 60_000), (req, res) => {
    return res.json(strangerHub.updateCallStatus(req.body?.status));
  });

  app.post('/api/stranger/advance', rateLimit(120, 60_000), (_req, res) => {
    return res.json(strangerHub.advanceStranger());
  });

  app.post('/api/stranger/lock', rateLimit(120, 60_000), (req, res) => {
    const locked = typeof req.body?.locked === 'boolean' ? req.body.locked : true;
    return res.json(strangerHub.setRoutineLocked(locked));
  });

  app.post('/api/stranger/reset', rateLimit(120, 60_000), (_req, res) => {
    return res.json(strangerHub.resetRoutine());
  });

  app.get('/api/stranger/poll', rateLimit(240, 60_000), (_req, res) => {
    return res.json(strangerHub.pollForSpectator());
  });

  app.get('/api/stranger/cue', rateLimit(240, 60_000), (_req, res) => {
    return res.json(strangerHub.pollForCue());
  });

  // Single Master Spectator Link (/go) — defaults to /c (Calculator Teleport)
  app.get('/api/master/target', rateLimit(240, 60_000), (_req, res) => {
    return res.json(masterHub.getState());
  });

  app.post('/api/master/target', rateLimit(120, 60_000), (req, res) => {
    return res.json(masterHub.setTarget(req.body?.target));
  });

  // ---------------------------------------------------------------------------
  // TRICK 13: NOTECAST ESP (/notecast <-> /nc + ESP32 50-Value Wi-Fi Broadcaster)
  // ---------------------------------------------------------------------------
  app.get('/api/notecast/state', (_req, res) => {
    return res.json(noteCastHub.getPublicState());
  });

  // Open endpoint for ESP32 hardware polling (no login required)
  app.get('/api/notecast/esp32', rateLimit(240, 60_000), (_req, res) => {
    return res.json(noteCastHub.getEsp32Payload());
  });

  app.post('/api/notecast/config', rateLimit(120, 60_000), (req, res) => {
    const patch = (req.body && typeof req.body === 'object' ? req.body : {}) as Partial<NoteCastConfig>;
    return res.json(noteCastHub.updateConfig(patch));
  });

  // Open endpoint for /nc spectator Notepad typing/erase fallback
  app.post('/api/notecast/typed', rateLimit(240, 60_000), (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    return res.json(
      noteCastHub.recordSpectatorInput({
        title: typeof body.title === 'string' ? body.title : undefined,
        body: typeof body.body === 'string' ? body.body : undefined,
        forceErase: body.forceErase === true,
      })
    );
  });

  app.post('/api/notecast/manual', rateLimit(120, 60_000), (req, res) => {
    return res.json(noteCastHub.setManualValue(typeof req.body?.text === 'string' ? req.body.text : ''));
  });

  app.post('/api/notecast/reset', rateLimit(120, 60_000), (_req, res) => {
    return res.json(noteCastHub.resetAll());
  });

  // ---------------------------------------------------------------------------
  // TRICK 14: INKPAPER REVEAL (/inkpad <-> /ip + Handwritten Photo Auto-Save)
  // ---------------------------------------------------------------------------
  app.get('/api/inkpaper/state', (_req, res) => {
    return res.json(inkPaperHub.getPublicState());
  });

  const parseInkSlot = (raw: unknown): InkPaperSlotNumber | null => {
    const n = Number(raw);
    if (n === 1 || n === 2 || n === 3 || n === 4 || n === 5) return n;
    return null;
  };

  const serveInkSlotPhoto = (slot: InkPaperSlotNumber, res: express.Response) => {
    const slotFile = getInkPaperSlotPhotoPath(slot);
    try {
      if (fs.existsSync(slotFile)) {
        res.setHeader('Content-Type', 'image/jpeg');
        return res.sendFile(slotFile);
      }
    } catch {
      // fallback below
    }
    const defaultPng = defaultInkPaperSlotPngs[slot];
    if (defaultPng && fs.existsSync(defaultPng)) {
      res.setHeader('Content-Type', 'image/png');
      return res.sendFile(defaultPng);
    }
    return res.status(404).end();
  };

  const handleInkPhotoUpload = (slot: InkPaperSlotNumber, req: express.Request, res: express.Response) => {
    const dataUrl = typeof req.body?.dataUrl === 'string' ? req.body.dataUrl : '';
    const match = /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
    if (!match) {
      return res.status(400).json({ error: 'Invalid image format. Use JPG, PNG, or WebP.' });
    }
    const buf = Buffer.from(match[2], 'base64');
    if (buf.length === 0 || buf.length > 6 * 1024 * 1024) {
      return res.status(400).json({ error: 'Image must be smaller than 6 MB.' });
    }
    try {
      const targetFile = getInkPaperSlotPhotoPath(slot);
      fs.mkdirSync(path.dirname(targetFile), { recursive: true });
      fs.writeFileSync(targetFile, buf);
      return res.json(inkPaperHub.markSlotPhotoUploaded(slot));
    } catch {
      return res.status(500).json({ error: 'Failed to save uploaded photo.' });
    }
  };

  app.get('/api/inkpaper/photo', (_req, res) => {
    return serveInkSlotPhoto(inkPaperHub.getPublicState().config.activeSlot, res);
  });

  app.get('/api/inkpaper/photo/:slot', (req, res) => {
    const slot = parseInkSlot(req.params.slot);
    if (!slot) return res.status(400).json({ error: 'Slot must be 1 to 5.' });
    return serveInkSlotPhoto(slot, res);
  });

  app.post('/api/inkpaper/photo', rateLimit(30, 60_000), (req, res) => {
    const slot = parseInkSlot(req.body?.slot) ?? inkPaperHub.getPublicState().config.activeSlot;
    return handleInkPhotoUpload(slot, req, res);
  });

  app.post('/api/inkpaper/photo/:slot', rateLimit(30, 60_000), (req, res) => {
    const slot = parseInkSlot(req.params.slot);
    if (!slot) return res.status(400).json({ error: 'Slot must be 1 to 5.' });
    return handleInkPhotoUpload(slot, req, res);
  });

  app.delete('/api/inkpaper/photo', rateLimit(30, 60_000), (_req, res) => {
    const slot = inkPaperHub.getPublicState().config.activeSlot;
    try {
      const target = getInkPaperSlotPhotoPath(slot);
      if (fs.existsSync(target)) fs.unlinkSync(target);
    } catch {
      // ignore
    }
    return res.json(inkPaperHub.clearSlotPhoto(slot));
  });

  app.delete('/api/inkpaper/photo/:slot', rateLimit(30, 60_000), (req, res) => {
    const slot = parseInkSlot(req.params.slot);
    if (!slot) return res.status(400).json({ error: 'Slot must be 1 to 5.' });
    try {
      const target = getInkPaperSlotPhotoPath(slot);
      if (fs.existsSync(target)) fs.unlinkSync(target);
    } catch {
      // ignore
    }
    return res.json(inkPaperHub.clearSlotPhoto(slot));
  });

  app.post('/api/inkpaper/slot', rateLimit(120, 60_000), (req, res) => {
    const slot = parseInkSlot(req.body?.slot);
    if (!slot) return res.status(400).json({ error: 'Slot must be 1 to 5.' });
    return res.json(inkPaperHub.selectSlot(slot));
  });

  app.post('/api/inkpaper/config', rateLimit(180, 60_000), (req, res) => {
    const patch = (req.body && typeof req.body === 'object' ? req.body : {}) as Partial<InkPaperConfig>;
    return res.json(inkPaperHub.updateConfig(patch));
  });

  app.post('/api/inkpaper/content', rateLimit(600, 60_000), (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    return res.json(inkPaperHub.updateContent(body));
  });

  app.post('/api/inkpaper/save', rateLimit(60, 60_000), (req, res) => {
    const src =
      req.body?.source === 'auto_idle' || req.body?.source === 'spectator_done'
        ? req.body.source
        : 'magician_remote';
    return res.json(inkPaperHub.triggerSave(src, req.body?.tab));
  });

  app.post('/api/inkpaper/saved', rateLimit(120, 60_000), (_req, res) => {
    return res.json(inkPaperHub.markSpectatorSaved());
  });

  app.post('/api/inkpaper/reset', rateLimit(60, 60_000), (_req, res) => {
    return res.json(inkPaperHub.resetSession());
  });

  // ---------------------------------------------------------------------------
  // VESPER — ZERO-PROCESS LIVE STATS, VIRTUAL DECK & REVEALS
  // ---------------------------------------------------------------------------
  app.get('/api/vesper/state', rateLimit(240, 60_000), (req, res) => {
    const slug = typeof req.query.slug === 'string' ? req.query.slug : undefined;
    return res.json(vesperHub.getPublicState(slug));
  });

  app.post('/api/vesper/config', rateLimit(120, 60_000), (req, res) => {
    const patch = (req.body && typeof req.body === 'object' ? req.body : {}) as Partial<VesperConfig>;
    return res.json(vesperHub.updateConfig(patch));
  });

  app.post('/api/vesper/peek', rateLimit(240, 60_000), (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const entry = vesperHub.recordPeek({
      source: body.source,
      category: body.category,
      slug: body.slug,
      label: body.label,
      topItem: body.topItem,
      topSubtitle: body.topSubtitle,
      candidates: body.candidates,
      cardCode: body.cardCode,
    });
    return res.json({ entry, state: vesperHub.getPublicState() });
  });

  app.post('/api/vesper/clear', rateLimit(60, 60_000), (_req, res) => {
    return res.json(vesperHub.clearFeed());
  });

  app.post('/api/vesper/lists', rateLimit(60, 60_000), (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    return res.json(
      vesperHub.upsertCustomList({
        id: body.id,
        name: body.name,
        subtitle: body.subtitle,
        items: body.items,
      })
    );
  });

  app.delete('/api/vesper/lists/:id', rateLimit(60, 60_000), (req, res) => {
    return res.json(vesperHub.deleteCustomList(req.params.id));
  });

  // ---------------------------------------------------------------------------
  // MAGIC IN THE AIR — SPECTATOR CALC/SEARCH → BLUETOOTH EARPIECE WHISPER
  // ---------------------------------------------------------------------------
  app.get('/api/air/state', rateLimit(240, 60_000), (_req, res) => {
    return res.json(magicAirHub.getPublicState());
  });

  app.post('/api/air/config', rateLimit(120, 60_000), (req, res) => {
    const patch = (req.body && typeof req.body === 'object' ? req.body : {}) as Partial<MagicAirConfig>;
    return res.json(magicAirHub.updateConfig(patch));
  });

  app.post('/api/air/event', rateLimit(300, 60_000), (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const ev = magicAirHub.pushEvent({
      kind: body.kind,
      value: body.value,
      rawDetail: body.rawDetail,
      clientId: typeof body.clientId === 'string' ? body.clientId : undefined,
    });
    return res.json({ event: ev, state: magicAirHub.getPublicState() });
  });

  app.post('/api/air/clear', rateLimit(60, 60_000), (_req, res) => {
    return res.json(magicAirHub.clearEvents());
  });

  app.post('/api/air/finish', rateLimit(60, 60_000), (_req, res) => {
    return res.json(magicAirHub.triggerFinish());
  });

  // Natural lifelike human TTS via Gemini 3.8 Flash Lite TTS (WAV + LRU cache + in-flight dedupe)
  app.get('/api/air/tts', rateLimit(180, 60_000), async (req, res) => {
    const rawText = String(req.query.text ?? '').trim();
    if (!rawText) {
      return res.status(400).json({ error: 'Missing text' });
    }
    const result = await synthesizeHumanSpeech({
      text: rawText,
      lang: req.query.lang,
      voice: req.query.voice,
      style: req.query.style,
    });
    if (!result.ok) {
      return res.status(result.status).json({ error: result.error, code: result.code });
    }
    res.setHeader('Content-Type', result.mimeType);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.setHeader('X-Voice-Engine', 'gemini-3.8-flash-lite-tts');
    res.setHeader('X-Voice-Cache', result.cached ? 'HIT' : 'MISS');
    return res.send(result.wav);
  });

  // Create new performance session (with unique token + collision-free 4-word remote path)
  app.post('/api/sessions', rateLimit(40, 60_000), (req, res) => {
    const body = req.body || {};
    const validModes = ['borrowed_phone', 'magician_only', 'accomplice', 'multi_spectator'];
    const mode = validModes.includes(body.mode) ? body.mode : 'borrowed_phone';
    const fourWords = Array.isArray(body.fourWords)
      ? body.fourWords.map((w: unknown) => String(w || ''))
      : undefined;
    const created = engine.createSession({
      magicianId: typeof body.magicianId === 'string' ? body.magicianId : 'guest-magician',
      magicianName: typeof body.magicianName === 'string' ? body.magicianName : 'Performer',
      mode,
      effectId: typeof body.effectId === 'string' ? body.effectId : 'web-search',
      expiryMinutes: Number(body.expiryMinutes) || 45,
      forceEnabled: Boolean(body.forceEnabled),
      forceValue: typeof body.forceValue === 'string' ? body.forceValue : undefined,
      revealStyle: typeof body.revealStyle === 'string' ? body.revealStyle : 'golden-burst',
      shortSlug: typeof body.shortSlug === 'string' ? body.shortSlug : undefined,
      fourWords,
      backExitMode: typeof body.backExitMode === 'string' ? body.backExitMode : 'google_replace',
      burnAfterExit: body.burnAfterExit !== undefined ? Boolean(body.burnAfterExit) : true,
      customEffectData: body.customEffectData || null,
      externalPathExists: (p) => {
        const parts = p.split('/').filter(Boolean);
        return parts.length === 4 && Boolean(remoteEngine.resolveByPathWords(parts[0], parts[1], parts[2], parts[3]));
      },
    });
    res.status(201).json(created);
  });

  // Expose real deployment public URL configuration (defaults to https://m01.in)
  app.get('/api/config/public-url', (req, res) => {
    const DEFAULT_PUBLIC_APP_URL = 'https://m01.in';
    const rawEnv = (process.env.PUBLIC_APP_URL || '').trim().replace(/\/+$/, '');
    const rawExplicit = /(?:^|\/\/)(?:www\.)?19cart\.shop$/i.test(rawEnv) ? '' : rawEnv;
    const explicitPublic = rawExplicit
      ? /^https?:\/\//i.test(rawExplicit)
        ? rawExplicit
        : `https://${rawExplicit}`
      : '';
    const envAppUrl = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
    const forwardedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
      .split(',')[0]
      .trim();
    const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https')
      .split(',')[0]
      .trim();

    const isPreviewOrLocalHost = (val: string) =>
      !val ||
      /ais-(dev|pre)-.*\.run\.app/i.test(val) ||
      /localhost|127\.0\.0\.1/i.test(val);

    let publicBaseUrl = explicitPublic;
    let source: 'PUBLIC_APP_URL' | 'APP_URL' | 'request_host' | 'default_domain' = 'PUBLIC_APP_URL';

    if (!publicBaseUrl && forwardedHost && !isPreviewOrLocalHost(forwardedHost)) {
      publicBaseUrl = `${proto}://${forwardedHost}`;
      source = 'request_host';
    }
    if (!publicBaseUrl && envAppUrl && /^https?:\/\//i.test(envAppUrl) && !isPreviewOrLocalHost(envAppUrl)) {
      publicBaseUrl = envAppUrl;
      source = 'APP_URL';
    }
    if (!publicBaseUrl) {
      publicBaseUrl = DEFAULT_PUBLIC_APP_URL;
      source = 'default_domain';
    }

    const isPreviewDomain =
      /ais-dev-.*\.run\.app/i.test(publicBaseUrl) || /localhost|127\.0\.0\.1/i.test(publicBaseUrl);
    return res.json({
      publicUrl: publicBaseUrl,
      publicBaseUrl,
      source,
      isPreviewDomain,
    });
  });

  // Validate spectator receiver session token (used by GET /r/:token and frontend verification)
  app.get('/api/r/:token/validate', rateLimit(180, 60_000), (req, res) => {
    const check = engine.validateReceiverToken(req.params.token);
    if (!check.valid) {
      const code = check.status === 'not_found' ? 404 : 410;
      return res.status(code).json({
        valid: false,
        status: check.status,
        error:
          check.status === 'expired'
            ? 'This session link has expired.'
            : check.status === 'ended'
            ? 'This performance session has ended.'
            : 'Invalid or unknown session token.',
      });
    }
    return res.json(check);
  });

  // Dedicated backend route for GET /r/:token (validates token on server; returns JSON for API clients or forwards valid/rejected SPA to browser)
  app.get('/r/:token', rateLimit(180, 60_000), (req, res, next) => {
    const check = engine.validateReceiverToken(req.params.token);
    const wantsJson =
      req.headers.accept?.includes('application/json') &&
      !req.headers.accept?.includes('text/html');
    if (wantsJson) {
      if (!check.valid) {
        return res.status(check.status === 'not_found' ? 404 : 410).json({
          valid: false,
          status: check.status,
          error:
            check.status === 'expired'
              ? 'This session link has expired.'
              : check.status === 'ended'
              ? 'This performance session has ended.'
              : 'Invalid or unknown session token.',
        });
      }
      return res.json(check);
    }
    if (!check.valid) {
      res.status(check.status === 'not_found' ? 404 : 410);
    }
    return next();
  });

  // Unified 4-word remote link resolver (maps /:w1/:w2/:w3/:w4 to either Mentalism Receiver or Remote Flash session)
  app.get('/api/resolve-words/:w1/:w2/:w3/:w4', rateLimit(180, 60_000), (req, res) => {
    const { w1, w2, w3, w4 } = req.params;

    const mentalism = engine.resolveFourWordPath(w1, w2, w3, w4);
    if (mentalism.valid) {
      return res.json({
        valid: true,
        kind: 'mentalism',
        sessionCode: mentalism.sessionCode,
        fourWordPath: mentalism.fourWordPath,
        status: mentalism.status,
        expiresAt: mentalism.expiresAt,
      });
    }
    if (mentalism.status === 'expired' || mentalism.status === 'ended') {
      return res.status(410).json({
        valid: false,
        kind: 'mentalism',
        status: mentalism.status,
        error:
          mentalism.status === 'expired'
            ? 'This session link has expired.'
            : 'This performance session has ended.',
      });
    }

    const flashView = remoteEngine.resolveByPathWords(w1, w2, w3, w4);
    if (flashView) {
      if (flashView.status !== 'active') {
        return res.status(410).json({
          valid: false,
          kind: 'remote_flash',
          status: flashView.status,
          error: 'This remote flash session has expired or ended.',
        });
      }
      return res.json({
        valid: true,
        kind: 'remote_flash',
        sessionId: flashView.sessionId,
        pathString: flashView.pathString,
        status: flashView.status,
        expiresAt: flashView.expiresAt,
      });
    }

    return res.status(404).json({
      valid: false,
      status: 'not_found',
      error: 'No active session matches this 4-word link.',
    });
  });

  // Update custom 4-word path for an active mentalism session (collision-checked & secret-verified)
  app.post('/api/sessions/:code/four-words', rateLimit(60, 60_000), (req, res) => {
    const code = req.params.code;
    const secret = String(req.headers['x-control-secret'] || '');
    if (!secret || !engine.verifyControlSecret(code, secret)) {
      return res.status(403).json({ error: 'Unauthorized session token.' });
    }
    const rawWords = Array.isArray(req.body?.fourWords)
      ? req.body.fourWords.map((w: unknown) => String(w || ''))
      : undefined;
    const result = engine.updateFourWords(code, rawWords, (p) => {
      const parts = p.split('/').filter(Boolean);
      return parts.length === 4 && Boolean(remoteEngine.resolveByPathWords(parts[0], parts[1], parts[2], parts[3]));
    });
    if (!result.ok) {
      return res.status(409).json({ error: result.error || 'Unable to update 4-word path.' });
    }
    return res.json({ state: result.state });
  });

  // Resolve single permanent Master Remote URL (/s) to magician's active live session
  app.get('/api/master', rateLimit(120, 60_000), (_req, res) => {
    const resolved = engine.resolveMasterChannel();
    return res.json(resolved);
  });

  // Resolve short memorable Chrome URL (/go/:slug) to active session (or clean redirect to Google)
  app.get('/api/go/:slug', rateLimit(120, 60_000), (req, res) => {
    const resolved = engine.resolveShortSlug(req.params.slug);
    return res.json(resolved);
  });

  // Public session lookup (safe subset only)
  app.get('/api/sessions/:code', rateLimit(120, 60_000), (req, res) => {
    const meta = engine.getPublicSessionMeta(req.params.code);
    if (!meta) {
      return res.status(404).json({ error: 'Session not found or expired.' });
    }
    return res.json(meta);
  });

  // HTTP control endpoint fallback (authenticated via session control secret or accomplice key)
  app.post('/api/sessions/:code/control', rateLimit(120, 60_000), (req, res) => {
    const code = req.params.code;
    const controlSecret = String(req.headers['x-control-secret'] || '');
    const accompliceKey = String(req.headers['x-accomplice-key'] || '');

    let actor: 'magician' | 'accomplice' | null = null;
    if (controlSecret && engine.verifyControlSecret(code, controlSecret)) {
      actor = 'magician';
    } else if (accompliceKey && engine.verifyAccompliceKey(code, accompliceKey)) {
      actor = 'accomplice';
    }

    if (!actor) {
      return res.status(403).json({ error: 'Unauthorized session control token.' });
    }

    const command = String(req.body?.command || '');
    const payload = (req.body?.payload && typeof req.body.payload === 'object') ? req.body.payload : {};
    const updated = engine.handleControllerCommand(code, actor, command, payload);
    if (!updated) {
      return res.status(404).json({ error: 'Session not found.' });
    }
    return res.json({ state: updated });
  });

  // Genuine Search APIs (Web, Images, Videos, Locations, Dictionary)
  app.get('/api/search', rateLimit(60, 60_000), async (req, res) => {
    const type = String(req.query.type || 'web');
    const q = String(req.query.q || '').trim();
    if (!q) {
      return res.status(400).json({ error: 'Search query parameter "q" is required.' });
    }

    try {
      if (type === 'web') {
        const data = await searchWeb(q);
        return res.json({ type, query: q, ...data });
      }
      if (type === 'images') {
        const results = await searchImages(q);
        return res.json({ type, query: q, results });
      }
      if (type === 'videos') {
        const results = await searchVideos(q);
        return res.json({ type, query: q, results });
      }
      if (type === 'locations') {
        const results = await searchLocations(q);
        return res.json({ type, query: q, results });
      }
      if (type === 'dictionary') {
        const result = await searchDictionary(q);
        return res.json({ type, query: q, result });
      }
      return res.status(400).json({ error: 'Unsupported search type.' });
    } catch (err) {
      console.error('Search endpoint error:', err);
      return res.status(500).json({ error: 'Search service temporarily unavailable.' });
    }
  });

  // SyncReveal Live Lookup + Instant WebSocket Push to Spectator's Face-Down Phone
  app.post('/api/sessions/:code/sync-reveal', rateLimit(90, 60_000), async (req, res) => {
    const code = req.params.code;
    const controlSecret = String(req.headers['x-control-secret'] || '');
    if (!controlSecret || !engine.verifyControlSecret(code, controlSecret)) {
      return res.status(403).json({ error: 'Unauthorized session token.' });
    }

    const modeRaw = String(req.body?.mode || 'google_images');
    const validModes: SyncRevealMode[] = ['standby', 'google_images', 'amazon_product', 'wikipedia', 'number'];
    const mode: SyncRevealMode = validModes.includes(modeRaw as SyncRevealMode)
      ? (modeRaw as SyncRevealMode)
      : 'google_images';
    const query = String(req.body?.query || '').trim().slice(0, 200);

    if (mode === 'standby' || !query) {
      const updated = engine.handleControllerCommand(code, 'magician', 'sync_standby', {});
      return res.json({ state: updated });
    }

    try {
      const payload: SyncRevealPayload = {
        mode,
        query,
        updatedAt: Date.now(),
      };

      if (mode === 'google_images') {
        payload.images = await searchImages(query);
      } else if (mode === 'wikipedia') {
        payload.wikipedia = await lookupWikipediaArticle(query);
      } else if (mode === 'amazon_product') {
        payload.amazon = await lookupAmazonProduct(query);
      } else if (mode === 'number') {
        const digitsOnly = query.replace(/[^0-9.\-]/g, '');
        payload.numberData = {
          value: query,
          digitsCount: digitsOnly.length || query.length,
          note: String(req.body?.note || '').trim().slice(0, 120) || undefined,
        };
      }

      const updated = engine.handleControllerCommand(code, 'magician', 'sync_push', { syncReveal: payload });
      return res.json({ state: updated, syncReveal: payload });
    } catch (err) {
      console.error('SyncReveal push error:', err);
      return res.status(500).json({ error: 'Could not push SyncReveal prediction.' });
    }
  });

  // ---------------------------------------------------------------------------
  // ADVANCED REMOTE MAGIC & FLASH CONTROL MODULE APIs (Isolated & Additive)
  // ---------------------------------------------------------------------------
  app.post('/api/remote-sessions', rateLimit(40, 60_000), (req, res) => {
    const body = req.body || {};
    const pathWords = Array.isArray(body.pathWords)
      ? body.pathWords.map((w: unknown) => String(w || ''))
      : undefined;
    const created = remoteEngine.createSession({
      mode: typeof body.mode === 'string' ? (body.mode as 'qr_remote') : 'qr_remote',
      expiryMinutes: Number(body.expiryMinutes) || 45,
      pathWords,
    });
    return res.status(201).json(created);
  });

  app.get('/api/remote-sessions/by-path/:w1/:w2/:w3/:w4', rateLimit(120, 60_000), (req, res) => {
    const { w1, w2, w3, w4 } = req.params;
    const view = remoteEngine.resolveByPathWords(w1, w2, w3, w4);
    if (!view) {
      return res.status(404).json({ error: 'Remote flash session not found or expired.' });
    }
    return res.json(view);
  });

  app.get('/api/remote-sessions/:id', rateLimit(120, 60_000), (req, res) => {
    const view = remoteEngine.getPublicMeta(req.params.id);
    if (!view) {
      return res.status(404).json({ error: 'Remote flash session not found.' });
    }
    return res.json(view);
  });

  app.post('/api/remote-sessions/:id/command', rateLimit(180, 60_000), (req, res) => {
    const id = req.params.id;
    const secret = String(req.headers['x-control-secret'] || '');
    if (!secret || !remoteEngine.verifyControlSecret(id, secret)) {
      return res.status(403).json({ error: 'Unauthorized remote session token.' });
    }
    const command = String(req.body?.command || '');
    const payload =
      req.body?.payload && typeof req.body.payload === 'object'
        ? (req.body.payload as Record<string, unknown>)
        : {};
    const updated = remoteEngine.handleControllerCommand(id, command, payload);
    if (!updated) {
      return res.status(404).json({ error: 'Remote flash session not found.' });
    }
    return res.json({ state: updated });
  });

  // Create HTTP server and attach WebSocket Receiver/Transmitter hub on /ws (noServer so Vite ws can share the HTTP server cleanly)
  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const pathname = new URL(request.url || '/', 'http://localhost').pathname;
    if (pathname === '/ws') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    }
  });

  interface SocketMeta {
    role?: 'magician' | 'accomplice' | 'spectator';
    sessionCode?: string;
    spectatorId?: string;
    remoteRole?: 'magician' | 'spectator';
    remoteSessionId?: string;
    remoteDeviceId?: string;
    msgCount: number;
    windowStart: number;
    isAlive: boolean;
  }

  const socketMetaMap = new WeakMap<WebSocket, SocketMeta>();

  wss.on('connection', (ws) => {
    const meta: SocketMeta = {
      msgCount: 0,
      windowStart: Date.now(),
      isAlive: true,
    };
    socketMetaMap.set(ws, meta);

    ws.on('pong', () => {
      meta.isAlive = true;
    });

    ws.on('message', (raw) => {
      // Per-socket message rate guard (allow rapid drawing strokes: 180 msgs / 10s)
      const now = Date.now();
      if (now - meta.windowStart > 10_000) {
        meta.windowStart = now;
        meta.msgCount = 0;
      }
      meta.msgCount += 1;
      if (meta.msgCount > 240) {
        ws.send(JSON.stringify({ type: 'error', message: 'Rate limit exceeded' }));
        return;
      }

      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(raw.toString()) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = String(msg.type || '');
      if (type === 'ping') {
        ws.send(JSON.stringify({ type: 'pong', ts: Date.now() }));
        return;
      }

      if (type === 'join') {
        const role = String(msg.role || '');
        const sessionCode = String(msg.sessionCode || '').toUpperCase().trim();
        if (!sessionCode) {
          ws.send(JSON.stringify({ type: 'error', message: 'Missing session code.' }));
          return;
        }

        if (role === 'magician') {
          const ok = engine.registerMagicianSocket(sessionCode, String(msg.controlSecret || ''), ws);
          if (!ok) {
            ws.send(JSON.stringify({ type: 'error', message: 'Invalid magician control credentials or session expired.' }));
            return;
          }
          meta.role = 'magician';
          meta.sessionCode = sessionCode;
          return;
        }

        if (role === 'accomplice') {
          const ok = engine.registerAccompliceSocket(sessionCode, String(msg.accompliceKey || ''), ws);
          if (!ok) {
            ws.send(JSON.stringify({ type: 'error', message: 'Invalid accomplice access key.' }));
            return;
          }
          meta.role = 'accomplice';
          meta.sessionCode = sessionCode;
          return;
        }

        if (role === 'spectator') {
          const joined = engine.registerSpectatorSocket(
            sessionCode,
            ws,
            typeof msg.spectatorId === 'string' ? msg.spectatorId : undefined,
            typeof msg.label === 'string' ? msg.label : undefined
          );
          if (!joined) {
            ws.send(JSON.stringify({ type: 'error', message: 'Session not found.' }));
            return;
          }
          meta.role = 'spectator';
          meta.sessionCode = sessionCode;
          meta.spectatorId = joined.spectatorId;
          return;
        }
        return;
      }

      // Remote Magic & Flash Control WebSocket namespace (strictly isolated from mentalism channels)
      if (type === 'remote:join') {
        const rRole = String(msg.role || '');
        const remoteSessionId = String(msg.sessionId || '').toUpperCase().trim();
        if (!remoteSessionId) {
          ws.send(JSON.stringify({ type: 'remote:error', message: 'Missing remote session ID.' }));
          return;
        }
        if (rRole === 'magician') {
          const ok = remoteEngine.registerMagicianSocket(
            remoteSessionId,
            String(msg.controlSecret || ''),
            ws
          );
          if (!ok) {
            ws.send(JSON.stringify({ type: 'remote:error', message: 'Invalid remote session token or expired.' }));
            return;
          }
          meta.remoteRole = 'magician';
          meta.remoteSessionId = remoteSessionId;
          return;
        }
        if (rRole === 'spectator') {
          const capRaw = String(msg.torchCapability || 'unsupported');
          const cap: FlashlightHardwareCapability =
            capRaw === 'native_android' || capRaw === 'browser_torch' ? capRaw : 'unsupported';
          const joined = remoteEngine.registerSpectatorSocket(
            remoteSessionId,
            ws,
            typeof msg.deviceId === 'string' ? msg.deviceId : undefined,
            typeof msg.label === 'string' ? msg.label : undefined,
            cap
          );
          if (!joined) {
            ws.send(JSON.stringify({ type: 'remote:error', message: 'Remote session not found.' }));
            return;
          }
          meta.remoteRole = 'spectator';
          meta.remoteSessionId = remoteSessionId;
          meta.remoteDeviceId = joined.deviceId;
          return;
        }
        return;
      }

      if (type === 'remote:command' && meta.remoteRole === 'magician' && meta.remoteSessionId) {
        const command = String(msg.command || '');
        const payload =
          msg.payload && typeof msg.payload === 'object'
            ? (msg.payload as Record<string, unknown>)
            : {};
        remoteEngine.handleControllerCommand(meta.remoteSessionId, command, payload);
        return;
      }

      if (
        type === 'remote:device_status' &&
        meta.remoteRole === 'spectator' &&
        meta.remoteSessionId &&
        meta.remoteDeviceId
      ) {
        const payload =
          msg.payload && typeof msg.payload === 'object'
            ? (msg.payload as Record<string, unknown>)
            : {};
        remoteEngine.updateDeviceStatus(meta.remoteSessionId, meta.remoteDeviceId, {
          torchCapability:
            payload.torchCapability === 'native_android' ||
            payload.torchCapability === 'browser_torch' ||
            payload.torchCapability === 'unsupported'
              ? (payload.torchCapability as FlashlightHardwareCapability)
              : undefined,
          flashlightState:
            payload.flashlightState === 'on' ||
            payload.flashlightState === 'off' ||
            payload.flashlightState === 'flashing' ||
            payload.flashlightState === 'unsupported'
              ? (payload.flashlightState as FlashlightLiveState)
              : undefined,
          screenState:
            payload.screenState === 'black' ||
            payload.screenState === 'flashing' ||
            payload.screenState === 'reveal' ||
            payload.screenState === 'standby'
              ? payload.screenState
              : undefined,
          reducedFlashSafeMode:
            typeof payload.reducedFlashSafeMode === 'boolean'
              ? payload.reducedFlashSafeMode
              : undefined,
          label: typeof payload.label === 'string' ? payload.label : undefined,
        });
        return;
      }

      if (
        type === 'remote:spectator_touch' &&
        meta.remoteRole === 'spectator' &&
        meta.remoteSessionId &&
        meta.remoteDeviceId
      ) {
        const act = typeof msg.action === 'string' ? (msg.action as RemoteActionType) : undefined;
        remoteEngine.handleSpectatorTouch(meta.remoteSessionId, meta.remoteDeviceId, act);
        return;
      }

      // SyncReveal instant WebSocket channel (Magician Studio/Notes <-> Spectator Face-Down Phone)
      if (type === 'sync:join') {
        const sRole = String(msg.role || '');
        if (sRole === 'magician') {
          syncHub.registerMagician(ws);
        } else if (sRole === 'spectator') {
          syncHub.registerSpectator(ws);
        }
        return;
      }

      if (type === 'sync:config') {
        syncHub.updateConfig({
          armed: typeof msg.armed === 'boolean' ? msg.armed : undefined,
          aiSmartFix: typeof msg.aiSmartFix === 'boolean' ? msg.aiSmartFix : undefined,
          mode: typeof msg.mode === 'string' ? (msg.mode as SyncRevealTargetMode) : undefined,
          amazonRegion: typeof msg.amazonRegion === 'string' ? (msg.amazonRegion as AmazonRegion) : undefined,
          spectatorLook: typeof msg.spectatorLook === 'string' ? (msg.spectatorLook as SpectatorLookMode) : undefined,
          browserTheme: typeof msg.browserTheme === 'string' ? (msg.browserTheme as BrowserTheme) : undefined,
          numberForce:
            msg.numberForce && typeof msg.numberForce === 'object'
              ? (msg.numberForce as Partial<NumberForceConfig>)
              : undefined,
        });
        return;
      }

      if (type === 'sync:trigger') {
        const q = String(msg.query || '').trim();
        if (q) {
          void syncHub.triggerPrediction({
            mode: typeof msg.mode === 'string' ? (msg.mode as SyncRevealTargetMode) : undefined,
            query: q,
            amazonRegion: typeof msg.amazonRegion === 'string' ? (msg.amazonRegion as AmazonRegion) : undefined,
          });
        }
        return;
      }

      if (type === 'sync:set_lock') {
        syncHub.setRoutineLocked(typeof msg.locked === 'boolean' ? msg.locked : true);
        return;
      }

      // Magic Calculator Teleport WebSocket channel (/calc <-> /c)
      if (type === 'calc:join') {
        const cRole = String(msg.role || '');
        if (cRole === 'magician') {
          calcHub.registerMagician(ws);
        } else if (cRole === 'spectator') {
          calcHub.registerSpectator(ws);
        }
        return;
      }

      if (type === 'calc:config' && msg.config && typeof msg.config === 'object') {
        calcHub.updateConfig(msg.config as Partial<CalcConfig>);
        return;
      }

      if (type === 'calc:mirror') {
        calcHub.broadcastMirror({
          value: String(msg.value ?? '0'),
          expression: typeof msg.expression === 'string' ? msg.expression : '',
        });
        return;
      }

      if (type === 'calc:teleport') {
        calcHub.triggerTeleport({
          value: String(msg.value ?? '0'),
          expression: typeof msg.expression === 'string' ? msg.expression : '',
          revealType:
            msg.revealType === 'message' ? 'message' : msg.revealType === 'number' ? 'number' : undefined,
          theme: typeof msg.theme === 'string' ? (msg.theme as CalcTheme) : undefined,
          throwDirection:
            typeof msg.throwDirection === 'string'
              ? (msg.throwDirection as CalcThrowDirection)
              : undefined,
        });
        return;
      }

      if (type === 'calc:shatter') {
        calcHub.triggerShatter();
        return;
      }

      if (type === 'calc:vanished') {
        calcHub.markSpectatorVanished();
        return;
      }

      if (type === 'calc:reset') {
        calcHub.resetRoutine();
        return;
      }

      if (type === 'calc:set_lock') {
        calcHub.setRoutineLocked(typeof msg.locked === 'boolean' ? msg.locked : true);
        return;
      }

      // Bicycle Card Deck Teleport WebSocket channel (/deck <-> /d)
      if (type === 'deck:join') {
        const dRole = String(msg.role || '');
        if (dRole === 'magician') {
          deckHub.registerMagician(ws);
        } else if (dRole === 'spectator') {
          deckHub.registerSpectator(ws);
        }
        return;
      }

      if (type === 'deck:config' && msg.config && typeof msg.config === 'object') {
        deckHub.updateConfig(msg.config as Partial<DeckConfig>);
        return;
      }

      if (type === 'deck:teleport') {
        deckHub.triggerTeleport({
          eventId: typeof msg.eventId === 'string' ? msg.eventId : undefined,
          rank: typeof msg.rank === 'string' ? (msg.rank as CardRank) : undefined,
          suit: typeof msg.suit === 'string' ? (msg.suit as CardSuit) : undefined,
          throwDirection:
            typeof msg.throwDirection === 'string'
              ? (msg.throwDirection as DeckThrowDirection)
              : undefined,
        });
        return;
      }

      if (type === 'deck:revealed') {
        deckHub.markSpectatorRevealed();
        return;
      }

      if (type === 'deck:shatter') {
        deckHub.triggerShatter();
        return;
      }

      if (type === 'deck:vanished') {
        deckHub.markSpectatorVanished();
        return;
      }

      if (type === 'deck:reset') {
        deckHub.resetRoutine();
        return;
      }

      if (type === 'deck:set_lock') {
        deckHub.setRoutineLocked(typeof msg.locked === 'boolean' ? msg.locked : true);
        return;
      }

      // Combined Calculator + Card Routine WebSocket channel (/combo <-> /x)
      if (type === 'combo:join') {
        const cbRole = String(msg.role || '');
        if (cbRole === 'magician') {
          comboHub.registerMagician(ws);
        } else if (cbRole === 'spectator') {
          comboHub.registerSpectator(ws);
        }
        return;
      }

      if (type === 'combo:config') {
        comboHub.updateConfig({
          calc:
            msg.calc && typeof msg.calc === 'object'
              ? (msg.calc as Partial<CalcConfig>)
              : undefined,
          deck:
            msg.deck && typeof msg.deck === 'object'
              ? (msg.deck as Partial<DeckConfig>)
              : undefined,
        });
        return;
      }

      if (type === 'combo:teleport_calc') {
        comboHub.triggerCalcTeleport({
          eventId: typeof msg.eventId === 'string' ? msg.eventId : undefined,
          value: String(msg.value ?? '0'),
          expression: typeof msg.expression === 'string' ? msg.expression : '',
          theme: typeof msg.theme === 'string' ? (msg.theme as CalcTheme) : undefined,
          throwDirection:
            typeof msg.throwDirection === 'string'
              ? (msg.throwDirection as CalcThrowDirection)
              : undefined,
        });
        return;
      }

      if (type === 'combo:shatter_calc') {
        comboHub.triggerCalcShatter();
        return;
      }

      if (type === 'combo:calc_vanished') {
        comboHub.markCalcVanished();
        return;
      }

      if (type === 'combo:activate_card') {
        comboHub.activateCardPhase();
        return;
      }

      if (type === 'combo:teleport_card') {
        comboHub.triggerCardTeleport({
          eventId: typeof msg.eventId === 'string' ? msg.eventId : undefined,
          rank: typeof msg.rank === 'string' ? (msg.rank as CardRank) : undefined,
          suit: typeof msg.suit === 'string' ? (msg.suit as CardSuit) : undefined,
          throwDirection:
            typeof msg.throwDirection === 'string'
              ? (msg.throwDirection as DeckThrowDirection)
              : undefined,
        });
        return;
      }

      if (type === 'combo:card_revealed') {
        comboHub.markCardRevealed();
        return;
      }

      if (type === 'combo:shatter_card') {
        comboHub.triggerCardShatter();
        return;
      }

      if (type === 'combo:card_vanished') {
        comboHub.markCardVanished();
        return;
      }

      if (type === 'combo:reset') {
        comboHub.resetRoutine();
        return;
      }

      if (type === 'combo:set_lock') {
        comboHub.setRoutineLocked(typeof msg.locked === 'boolean' ? msg.locked : true);
        return;
      }

      // Hypermnesia Contacts Memory Reveal WebSocket channel (/contacts <-> /p)
      if (type === 'hm:join') {
        const hRole = String(msg.role || '');
        if (hRole === 'peek') {
          hmHub.registerPeek(ws);
        } else {
          hmHub.registerPerformer(ws);
        }
        return;
      }

      if (type === 'hm:search') {
        hmHub.updateLiveSearch(String(msg.query || ''));
        return;
      }

      if (type === 'hm:select') {
        hmHub.recordContactSelection({
          tappedContactId: String(msg.tappedContactId || ''),
          searchQuery: typeof msg.searchQuery === 'string' ? msg.searchQuery : undefined,
          overrideForce: typeof msg.overrideForce === 'boolean' ? msg.overrideForce : false,
        });
        return;
      }

      if (type === 'hm:config' && msg.config && typeof msg.config === 'object') {
        hmHub.updateConfig(msg.config as Partial<HypermnesiaConfig>);
        return;
      }

      if (type === 'hm:set_lock') {
        hmHub.setRoutineLocked(typeof msg.locked === 'boolean' ? msg.locked : true);
        return;
      }

      if (type === 'hm:reset') {
        hmHub.resetSession();
        return;
      }

      // Duality Video Prediction WebSocket channel (/video <-> /t)
      if (type === 'duality:join') {
        const dRole = String(msg.role || '');
        if (dRole === 'transmitter') {
          dualityHub.registerTransmitter(ws);
        } else {
          dualityHub.registerPlayer(ws);
        }
        return;
      }

      if (type === 'duality:config' && msg.config && typeof msg.config === 'object') {
        dualityHub.updateConfig(msg.config as Partial<DualityConfig>);
        return;
      }

      if (type === 'duality:predict') {
        dualityHub.pushPrediction({
          text: typeof msg.text === 'string' ? msg.text : undefined,
          subtext: typeof msg.subtext === 'string' ? msg.subtext : undefined,
          mode: typeof msg.mode === 'string' ? (msg.mode as DualityPredictionMode) : undefined,
          strokes: Array.isArray(msg.strokes) ? (msg.strokes as DualityStroke[]) : undefined,
          recordHistory: typeof msg.recordHistory === 'boolean' ? msg.recordHistory : true,
          originId: typeof msg.originId === 'string' ? msg.originId : undefined,
        });
        return;
      }

      if (type === 'duality:playback') {
        const action = String(msg.action || 'play') as DualityPlaybackCommand['action'];
        const timeSec = typeof msg.timeSec === 'number' ? msg.timeSec : undefined;
        dualityHub.issuePlaybackCommand(action, timeSec);
        return;
      }

      if (type === 'duality:set_lock') {
        dualityHub.setRoutineLocked(typeof msg.locked === 'boolean' ? msg.locked : true);
        return;
      }

      if (type === 'duality:teleport') {
        dualityHub.triggerTeleport({
          eventId: typeof msg.eventId === 'string' ? msg.eventId : undefined,
          throwDirection:
            typeof msg.throwDirection === 'string'
              ? (msg.throwDirection as DualityThrowDirection)
              : undefined,
        });
        return;
      }

      if (type === 'duality:shatter') {
        dualityHub.triggerShatter();
        return;
      }

      if (type === 'duality:vanished') {
        dualityHub.markSpectatorVanished();
        return;
      }

      if (type === 'duality:reset') {
        dualityHub.resetSession();
        return;
      }

      // Magical Voice Vanish Number WebSocket channel (/voice <-> /v)
      if (type === 'voice:join') {
        const vRole = String(msg.role || '');
        if (vRole === 'magician') {
          voiceHub.registerMagician(ws);
        } else if (vRole === 'spectator') {
          voiceHub.registerSpectator(ws);
        }
        return;
      }

      if (type === 'voice:config' && msg.config && typeof msg.config === 'object') {
        voiceHub.updateConfig(msg.config as Partial<VoiceVanishConfig>);
        return;
      }

      if (type === 'voice:draft') {
        voiceHub.updateDraftNumbers(Array.isArray(msg.numbers) ? msg.numbers : []);
        return;
      }

      if (type === 'voice:activate') {
        voiceHub.activateSequence(Array.isArray(msg.numbers) ? msg.numbers : []);
        return;
      }

      if (type === 'voice:vanished') {
        voiceHub.markVanished();
        return;
      }

      if (type === 'voice:reset') {
        voiceHub.resetRoutine();
        return;
      }

      if (type === 'voice:set_lock') {
        voiceHub.setRoutineLocked(typeof msg.locked === 'boolean' ? msg.locked : true);
        return;
      }

      // Live Voice Notepad WebSocket channel (/notes <-> /n)
      if (type === 'notes:join') {
        const nRole = String(msg.role || '');
        if (nRole === 'magician') {
          voiceNotesHub.registerMagician(ws);
        } else if (nRole === 'spectator') {
          voiceNotesHub.registerSpectator(ws);
        }
        return;
      }

      if (type === 'notes:config' && msg.config && typeof msg.config === 'object') {
        voiceNotesHub.updateConfig(msg.config as Partial<VoiceNotesConfig>);
        return;
      }

      if (type === 'notes:listen') {
        const typed = typeof msg.spectatorTyped === 'string' ? msg.spectatorTyped : undefined;
        voiceNotesHub.startListening(typed);
        return;
      }

      if (type === 'notes:update') {
        voiceNotesHub.updateSpokenContent({ lines: msg.lines, rawTranscript: msg.rawTranscript });
        return;
      }

      if (type === 'notes:magician_note') {
        voiceNotesHub.updateMagicianTyped({ title: msg.title, body: msg.body });
        return;
      }

      if (type === 'notes:spectator_reveal') {
        voiceNotesHub.revealFromSpectatorLongPress();
        return;
      }

      if (type === 'notes:spectator_hide') {
        voiceNotesHub.hideFromSpectatorLongPress();
        return;
      }

      if (type === 'notes:spectator_typed') {
        voiceNotesHub.updateSpectatorTyped(msg.text);
        return;
      }

      if (type === 'notes:reveal') {
        voiceNotesHub.revealNow({ lines: msg.lines, rawTranscript: msg.rawTranscript });
        return;
      }

      if (type === 'notes:vanished') {
        voiceNotesHub.markVanished();
        return;
      }

      if (type === 'notes:reset') {
        voiceNotesHub.resetRoutine();
        return;
      }

      if (type === 'notes:doodle') {
        const result = voiceNotesHub.pushDoodle({
          imageDataUrl: msg.imageDataUrl,
          spokenSummary: msg.spokenSummary,
          primaryLabel: msg.primaryLabel,
          colorsUsed: msg.colorsUsed,
          writtenText: msg.writtenText,
          writtenColor: msg.writtenColor,
          strokesCount: msg.strokesCount,
          trigger: msg.trigger,
        });
        if (result.state.doodle?.imageDataUrl) {
          runDoodleVisionAsync({
            imageDataUrl: result.state.doodle.imageDataUrl,
            writtenText: result.state.doodle.writtenText,
            updatedAt: result.state.doodle.updatedAt,
            trigger: result.state.doodle.trigger,
          });
        } else if (result.event?.text) {
          magicAirHub.pushEvent({
            kind: result.event.trigger === 'erase' ? 'erase_reveal' : 'doodle_reveal',
            value: result.event.text,
            rawDetail: result.event.rawDetail ? `Doodle · ${result.event.rawDetail}` : 'Doodle',
          });
        }
        return;
      }

      if (type === 'notes:doodle_clear') {
        voiceNotesHub.clearDoodle();
        return;
      }

      if (type === 'notes:set_lock') {
        voiceNotesHub.setRoutineLocked(typeof msg.locked === 'boolean' ? msg.locked : true);
        return;
      }

      // Stranger Dialer WebSocket channel (/stranger <-> /call <-> /sc)
      if (type === 'stranger:join') {
        const sRole = String(msg.role || '');
        if (sRole === 'magician' || sRole === 'cue') {
          strangerHub.register(ws, sRole);
        } else {
          strangerHub.register(ws, 'spectator');
        }
        return;
      }

      if (type === 'stranger:config' && msg.patch && typeof msg.patch === 'object') {
        strangerHub.updateConfig(msg.patch as Partial<StrangerConfig>);
        return;
      }

      if (type === 'stranger:set_reveal') {
        strangerHub.setReveal({
          kind: msg.kind,
          label: msg.label,
          source: msg.source,
        });
        return;
      }

      if (type === 'stranger:set_doodle') {
        strangerHub.setDoodle({
          imageDataUrl: msg.imageDataUrl,
          strokesCount: msg.strokesCount,
          detectedLabel: msg.detectedLabel,
          customLabel: msg.customLabel,
        });
        return;
      }

      if (type === 'stranger:clear_doodle') {
        strangerHub.clearDoodle();
        return;
      }

      if (type === 'stranger:start_call') {
        strangerHub.startCall({
          dialedNumber: msg.dialedNumber,
          modeUsed: msg.modeUsed,
          strangerName: msg.strangerName,
          strangerPhone: msg.strangerPhone,
        });
        return;
      }

      if (type === 'stranger:call_status') {
        strangerHub.updateCallStatus(msg.status);
        return;
      }

      if (type === 'stranger:advance') {
        strangerHub.advanceStranger();
        return;
      }

      if (type === 'stranger:reset') {
        strangerHub.resetRoutine();
        return;
      }

      if (type === 'master:join') {
        masterHub.register(ws, msg.role === 'magician' ? 'magician' : 'spectator');
        return;
      }

      if (type === 'master:set_target') {
        masterHub.setTarget(msg.target);
        return;
      }

      if (type === 'vesper:join') {
        vesperHub.register(ws, msg.role === 'magician' ? 'magician' : 'spectator');
        return;
      }

      if (type === 'vesper:config' && msg.patch && typeof msg.patch === 'object') {
        vesperHub.updateConfig(msg.patch as Partial<VesperConfig>);
        return;
      }

      if (type === 'vesper:peek') {
        vesperHub.recordPeek({
          source:
            msg.source === 'deck' || msg.source === 'manual' ? msg.source : 'stats',
          category:
            msg.category === 'movies' ||
            msg.category === 'music' ||
            msg.category === 'books' ||
            msg.category === 'tv' ||
            msg.category === 'custom' ||
            msg.category === 'cards'
              ? msg.category
              : undefined,
          slug: typeof msg.slug === 'string' ? msg.slug : undefined,
          label: typeof msg.label === 'string' ? msg.label : undefined,
          topItem: typeof msg.topItem === 'string' ? msg.topItem : '',
          topSubtitle: typeof msg.topSubtitle === 'string' ? msg.topSubtitle : undefined,
          candidates: Array.isArray(msg.candidates)
            ? (msg.candidates as import('./src/server/vesperHub.ts').VesperCandidate[])
            : undefined,
          cardCode: typeof msg.cardCode === 'string' ? msg.cardCode : undefined,
        });
        return;
      }

      if (type === 'vesper:clear') {
        vesperHub.clearFeed();
        return;
      }

      if (type === 'air:join') {
        magicAirHub.register(ws, msg.role === 'magician' ? 'magician' : 'spectator');
        return;
      }

      if (type === 'air:config' && msg.patch && typeof msg.patch === 'object') {
        magicAirHub.updateConfig(msg.patch as Partial<MagicAirConfig>);
        return;
      }

      if (type === 'air:event') {
        const rawKind = msg.kind;
        magicAirHub.pushEvent({
          kind:
            rawKind === 'calc_equals' ||
            rawKind === 'calc_expr' ||
            rawKind === 'calc_typing' ||
            rawKind === 'search_submit' ||
            rawKind === 'search_typing' ||
            rawKind === 'erase_reveal'
              ? rawKind
              : 'search_submit',
          value: typeof msg.value === 'string' ? msg.value : '',
          rawDetail: typeof msg.rawDetail === 'string' ? msg.rawDetail : undefined,
          clientId: typeof msg.clientId === 'string' ? msg.clientId : undefined,
        });
        return;
      }

      if (type === 'air:clear') {
        magicAirHub.clearEvents();
        return;
      }

      if (type === 'air:finish') {
        magicAirHub.triggerFinish();
        return;
      }

      if (type === 'notecast:join') {
        if (msg.role === 'magician') {
          noteCastHub.registerMagician(ws);
        } else {
          noteCastHub.registerSpectator(ws);
        }
        return;
      }

      if (type === 'notecast:typed') {
        noteCastHub.recordSpectatorInput({
          title: typeof msg.title === 'string' ? msg.title : undefined,
          body: typeof msg.body === 'string' ? msg.body : undefined,
          forceErase: msg.forceErase === true,
        });
        return;
      }

      if (type === 'inkpaper:join') {
        if (msg.role === 'magician') {
          inkPaperHub.registerMagician(ws);
        } else {
          inkPaperHub.registerSpectator(ws);
        }
        return;
      }

      if (type === 'inkpaper:content') {
        inkPaperHub.updateContent(
          {
            activeTab: msg.activeTab,
            strokes: msg.strokes,
            noteText: msg.noteText,
            calcExpression: msg.calcExpression,
            calcValue: msg.calcValue,
          },
          ws
        );
        return;
      }

      if (type === 'inkpaper:save') {
        const src =
          msg.source === 'auto_idle' || msg.source === 'spectator_done'
            ? msg.source
            : 'magician_remote';
        inkPaperHub.triggerSave(src, msg.tab);
        return;
      }

      if (type === 'inkpaper:saved_ack') {
        inkPaperHub.markSpectatorSaved();
        return;
      }

      if (type === 'inkpaper:reset') {
        inkPaperHub.resetSession();
        return;
      }

      if (!meta.sessionCode || !meta.role) return;

      if (type === 'controller:command' && (meta.role === 'magician' || meta.role === 'accomplice')) {
        const command = String(msg.command || '');
        const payload = (msg.payload && typeof msg.payload === 'object')
          ? (msg.payload as Record<string, unknown>)
          : {};
        engine.handleControllerCommand(meta.sessionCode, meta.role, command, payload);
        return;
      }

      if (type === 'spectator:action' && meta.role === 'spectator' && meta.spectatorId) {
        const action = String(msg.action || '');
        const payload = (msg.payload && typeof msg.payload === 'object')
          ? (msg.payload as Record<string, unknown>)
          : {};
        engine.handleSpectatorInteraction(meta.sessionCode, meta.spectatorId, action, payload);
      }
    });

    ws.on('close', () => {
      syncHub.unregister(ws);
      calcHub.unregister(ws);
      deckHub.unregister(ws);
      comboHub.unregister(ws);
      hmHub.unregister(ws);
      dualityHub.unregister(ws);
      voiceHub.unregister(ws);
      voiceNotesHub.unregister(ws);
      strangerHub.unregister(ws);
      masterHub.unregister(ws);
      vesperHub.unregister(ws);
      magicAirHub.unregister(ws);
      noteCastHub.unregister(ws);
      inkPaperHub.unregister(ws);
      if (meta.sessionCode && meta.role) {
        engine.unregisterSocket(meta.sessionCode, meta.role, ws, meta.spectatorId);
      }
      if (meta.remoteSessionId && meta.remoteRole) {
        remoteEngine.unregisterSocket(meta.remoteSessionId, meta.remoteRole, ws, meta.remoteDeviceId);
      }
    });
  });

  // WebSocket liveness heartbeat
  const heartbeat = setInterval(() => {
    wss.clients.forEach((client) => {
      const meta = socketMetaMap.get(client);
      if (!meta) return;
      if (!meta.isAlive) {
        client.terminate();
        return;
      }
      meta.isAlive = false;
      client.ping();
    });
  }, 30_000);

  wss.on('close', () => {
    clearInterval(heartbeat);
    engine.dispose();
    remoteEngine.dispose();
  });

  // Frontend Vite middleware (dev) or static dist bundle (prod)
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR === 'true' ? false : { server, path: '/__vite_hmr' },
        ws: { server, path: '/__vite_hmr' },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath, { index: false }));
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Magic Mind real-time server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Magic Mind server:', err);
  process.exit(1);
});
