# Magic Mind — Professional Mobile Mentalism System

Magic Mind is a full-stack, spectator-device-based real-time mobile mentalism platform featuring a private Magician Control System, a zero-install browser Spectator Receiver, a Stealth Gesture Transmitter, an Authorized Accomplice Console, genuine live search APIs, 15 built-in performance effects, and an unlimited Custom Magic Creator.

## Architecture

- **Frontend**: React 19 + TypeScript + Tailwind CSS v4 + Motion
- **Backend**: Node.js + Express + `ws` WebSocket Server (`server.ts`, `src/server/realtimeEngine.ts`, `src/server/searchService.ts`)
- **Database & Auth**: Firebase Authentication (Google Sign-In) + Cloud Firestore (`firebase-blueprint.json`, `firestore.rules`)
- **Real-Time Communication**: Dedicated WebSocket room hub (`/ws`) with cryptographically tokenized sessions, automatic reconnection with full state sync, per-seat multi-spectator isolation, session expiry enforcement, and live drawing stroke mirroring.

## Performance Modes

1. **Borrowed Spectator Phone**: Share the unique Receiver URL (`/r/:sessionCode`) or scannable QR code. Works on Android Chrome, iPhone Safari, tablets, and desktop browsers with zero app installation.
2. **Magician Phone Only**: Run an inline solo stage toggle directly on the magician's phone.
3. **Accomplice Mode**: Share the private key-protected Accomplice Transmitter URL (`/a/:sessionCode?key=...`) with an authorized assistant to monitor live inputs, push secret cues, or trigger reveals remotely.
4. **Multiple Spectators**: Connect multiple audience browsers simultaneously into the same session, each tracked independently with per-spectator reveal controls.

## Environment Configuration

See `.env.example`:

- `PUBLIC_APP_URL`: Your real public HTTPS production domain (e.g. `https://magicmind.yourdomain.com` or your Cloud Run / Render URL). Never use the Google AI Studio developer preview URL (`ais-dev-*.run.app`) for external spectator devices.
- `GEMINI_API_KEY`: Server-side key used for grounded Google Search and YouTube video results via `@google/genai`.
- `APP_URL`: Runtime fallback URL.
- Wikimedia Commons, Wikipedia, OpenStreetMap Nominatim, and Free Dictionary APIs require no additional API keys.

## Production Deployment (Public HTTPS Domain)

Deploy Magic Mind to any Node.js / Docker hosting platform that supports HTTPS and WebSockets (`/ws`):

### Option 1: Render (`render.yaml` included)
1. Push this repository to GitHub and create a new **Blueprint** on Render.
2. Set `PUBLIC_APP_URL` to your assigned `https://<service>.onrender.com` URL (or your custom domain after DNS verification) and set `GEMINI_API_KEY`.
3. Render automatically provisions HTTPS and routes WebSockets (`/ws`) + receiver paths (`/r/:token`, `/:w1/:w2/:w3/:w4`).

### Option 2: Google Cloud Run (`Dockerfile` included)
```bash
gcloud run deploy magic-mind \
  --source . \
  --region us-central1 \
  --allow-unauthenticated \
  --port 3000 \
  --set-env-vars "NODE_ENV=production,PUBLIC_APP_URL=https://YOUR-CLOUD-RUN-OR-CUSTOM-DOMAIN"
```

### Option 3: Local / Self-Hosted Build
```bash
npm install
npm run build
PUBLIC_APP_URL="https://your-production-domain.com" npm start
```

### Public Verification Checklist
1. Confirm `GET https://YOUR-DOMAIN/api/health` returns `{ "ok": true }`.
2. Confirm `GET https://YOUR-DOMAIN/api/config/public-url` returns your public HTTPS domain with `"isPreviewDomain": false`.
3. Generate a session, confirm the dashboard displays **Destination Verified**, and open the `/r/:token` or 4-word link from another phone on cellular data.

