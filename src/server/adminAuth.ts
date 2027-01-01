import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type express from 'express';

const COOKIE_NAME = 'm01_admin_session';
const REMEMBER_MAX_AGE_SEC = 60 * 60 * 24 * 30; // 30 days
const SHORT_MAX_AGE_SEC = 60 * 60 * 12; // 12 hours

interface StoredLicenseCredential {
  salt: string;
  hash: string;
  createdAt: number;
}

interface SessionPayload {
  sub: string;
  iat: number;
  exp: number;
  rem: boolean;
}

function sha256Buffer(input: string): Buffer {
  return crypto.createHash('sha256').update(input, 'utf8').digest();
}

function safeEqualText(a: string, b: string): boolean {
  const ha = sha256Buffer(a);
  const hb = sha256Buffer(b);
  return crypto.timingSafeEqual(ha, hb);
}

function hashSecret(secret: string, saltHex?: string): { salt: string; hash: string } {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(secret, salt, 64).toString('hex');
  return { salt, hash: derived };
}

function verifySecretHash(secret: string, salt: string, expectedHashHex: string): boolean {
  try {
    const actual = crypto.scryptSync(secret, salt, 64);
    const expected = Buffer.from(expectedHashHex, 'hex');
    if (actual.length !== expected.length) return false;
    return crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  const parts = header.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

export class AdminAuthManager {
  private readonly sessionSecret: Buffer;
  private readonly licensePath: string;
  private stored: StoredLicenseCredential | null = null;
  private storedMtimeMs = -1;

  constructor(baseDir: string = process.cwd()) {
    const envSecret = process.env.ADMIN_SESSION_SECRET?.trim();
    if (envSecret) {
      this.sessionSecret = sha256Buffer(envSecret);
    } else {
      const secretPath = path.join(baseDir, 'data', 'admin-secret.key');
      let loaded: Buffer | null = null;
      try {
        if (fs.existsSync(secretPath)) {
          const hex = fs.readFileSync(secretPath, 'utf8').trim();
          if (/^[0-9a-f]{64}$/i.test(hex)) {
            loaded = Buffer.from(hex, 'hex');
          }
        }
      } catch {
        loaded = null;
      }
      if (loaded) {
        this.sessionSecret = loaded;
      } else {
        const fresh = crypto.randomBytes(32);
        this.sessionSecret = fresh;
        try {
          fs.mkdirSync(path.dirname(secretPath), { recursive: true });
          fs.writeFileSync(secretPath, fresh.toString('hex'), { encoding: 'utf8', mode: 0o600 });
        } catch {
          // keep in-memory secret if disk is read-only
        }
      }
    }

    this.licensePath = path.join(baseDir, 'data', 'admin-license.json');
    this.loadStored();
  }

  private loadStored(): void {
    try {
      if (!fs.existsSync(this.licensePath)) {
        this.stored = null;
        this.storedMtimeMs = -1;
        return;
      }
      const stat = fs.statSync(this.licensePath);
      if (this.stored && stat.mtimeMs === this.storedMtimeMs) {
        return;
      }
      const raw = JSON.parse(fs.readFileSync(this.licensePath, 'utf8')) as Partial<StoredLicenseCredential>;
      if (
        typeof raw.salt === 'string' &&
        typeof raw.hash === 'string' &&
        raw.hash.length === 128
      ) {
        this.stored = {
          salt: raw.salt,
          hash: raw.hash,
          createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : Date.now(),
        };
        this.storedMtimeMs = stat.mtimeMs;
      } else {
        this.stored = null;
        this.storedMtimeMs = -1;
      }
    } catch {
      this.stored = null;
      this.storedMtimeMs = -1;
    }
  }

  private persistStored(cred: StoredLicenseCredential): void {
    this.stored = cred;
    try {
      fs.mkdirSync(path.dirname(this.licensePath), { recursive: true });
      fs.writeFileSync(this.licensePath, JSON.stringify(cred, null, 2), {
        encoding: 'utf8',
        mode: 0o600,
      });
      this.storedMtimeMs = fs.statSync(this.licensePath).mtimeMs;
    } catch {
      // keep in-memory copy if disk is read-only
    }
  }

  private getEnvLicenseKey(): string | null {
    const key = (process.env.ADMIN_LICENSE_KEY || '').trim();
    return key || null;
  }

  isConfigured(): boolean {
    this.loadStored();
    return Boolean(this.getEnvLicenseKey() || this.stored);
  }

  isSetupRequired(): boolean {
    return !this.isConfigured();
  }

  isEnvManaged(): boolean {
    return Boolean(this.getEnvLicenseKey());
  }

  setupFirstLicenseKey(rawKey: string): { ok: boolean; error?: string } {
    if (this.isConfigured()) {
      return { ok: false, error: 'Licence key is already configured.' };
    }
    const key = rawKey.trim();
    if (key.length < 3 || key.length > 128) {
      return { ok: false, error: 'Licence key must be between 3 and 128 characters.' };
    }
    const { salt, hash } = hashSecret(key);
    this.persistStored({
      salt,
      hash,
      createdAt: Date.now(),
    });
    return { ok: true };
  }

  verifyLicenseKey(rawKey: string): { ok: boolean } {
    const key = rawKey.trim();
    if (!key) return { ok: false };

    const envKey = this.getEnvLicenseKey();
    if (envKey) {
      return { ok: safeEqualText(key, envKey) };
    }

    this.loadStored();
    if (!this.stored) return { ok: false };
    return { ok: verifySecretHash(key, this.stored.salt, this.stored.hash) };
  }

  changeLicenseKey(currentKeyRaw: string, newKeyRaw: string): { ok: boolean; error?: string } {
    if (this.isEnvManaged()) {
      return {
        ok: false,
        error: 'Licence key is managed in Settings > Secrets (ADMIN_LICENSE_KEY). Update it there.',
      };
    }
    this.loadStored();
    if (!this.stored) {
      return { ok: false, error: 'Licence key is not set up yet.' };
    }
    const currentKey = currentKeyRaw.trim();
    const newKey = newKeyRaw.trim();
    if (!verifySecretHash(currentKey, this.stored.salt, this.stored.hash)) {
      return { ok: false, error: 'Current licence key is incorrect.' };
    }
    if (newKey.length < 3 || newKey.length > 128) {
      return { ok: false, error: 'New licence key must be between 3 and 128 characters.' };
    }
    const { salt, hash } = hashSecret(newKey);
    this.persistStored({
      salt,
      hash,
      createdAt: Date.now(),
    });
    return { ok: true };
  }

  createSessionToken(remember: boolean): string {
    const now = Date.now();
    const ttlMs = (remember ? REMEMBER_MAX_AGE_SEC : SHORT_MAX_AGE_SEC) * 1000;
    const payload: SessionPayload = {
      sub: 'licensed',
      iat: now,
      exp: now + ttlMs,
      rem: remember,
    };
    const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const sig = crypto
      .createHmac('sha256', this.sessionSecret)
      .update(body, 'utf8')
      .digest('base64url');
    return `v1.${body}.${sig}`;
  }

  verifySessionToken(token: string | null | undefined): SessionPayload | null {
    if (!token || typeof token !== 'string') return null;
    const parts = token.split('.');
    if (parts.length !== 3 || parts[0] !== 'v1') return null;
    const body = parts[1];
    const sig = parts[2];
    const expectedSig = crypto
      .createHmac('sha256', this.sessionSecret)
      .update(body, 'utf8')
      .digest('base64url');
    if (!safeEqualText(sig, expectedSig)) return null;

    try {
      const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as SessionPayload;
      if (!payload || typeof payload.sub !== 'string' || typeof payload.exp !== 'number') {
        return null;
      }
      if (Date.now() > payload.exp) return null;
      return payload;
    } catch {
      return null;
    }
  }

  extractToken(req: express.Request): string | null {
    const authHeader = req.headers.authorization;
    if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
      const t = authHeader.slice(7).trim();
      if (t) return t;
    }
    const cookies = parseCookies(req.headers.cookie);
    return cookies[COOKIE_NAME] || null;
  }

  getAuthenticatedSession(req: express.Request): SessionPayload | null {
    return this.verifySessionToken(this.extractToken(req));
  }

  setSessionCookie(req: express.Request, res: express.Response, token: string, remember: boolean): void {
    const isHttps =
      req.secure ||
      req.headers['x-forwarded-proto'] === 'https' ||
      process.env.NODE_ENV === 'production';

    const parts = [
      `${COOKIE_NAME}=${encodeURIComponent(token)}`,
      'Path=/',
      'HttpOnly',
    ];
    if (remember) {
      parts.push(`Max-Age=${REMEMBER_MAX_AGE_SEC}`);
    }
    if (isHttps) {
      parts.push('Secure', 'SameSite=None', 'Partitioned');
    } else {
      parts.push('SameSite=Lax');
    }
    res.setHeader('Set-Cookie', parts.join('; '));
  }

  clearSessionCookie(req: express.Request, res: express.Response): void {
    const isHttps =
      req.secure ||
      req.headers['x-forwarded-proto'] === 'https' ||
      process.env.NODE_ENV === 'production';
    const parts = [
      `${COOKIE_NAME}=`,
      'Path=/',
      'HttpOnly',
      'Max-Age=0',
    ];
    if (isHttps) {
      parts.push('Secure', 'SameSite=None', 'Partitioned');
    } else {
      parts.push('SameSite=Lax');
    }
    res.setHeader('Set-Cookie', parts.join('; '));
  }

  verifyCsrf(req: express.Request): boolean {
    if (req.headers['x-requested-with'] === 'fetch') return true;
    const origin = req.headers.origin;
    if (!origin || typeof origin !== 'string') return false;
    try {
      const originHost = new URL(origin).host.toLowerCase();
      const forwardedHost = String(req.headers['x-forwarded-host'] || '').split(',')[0].trim().toLowerCase();
      const host = String(req.headers.host || '').trim().toLowerCase();
      return Boolean(originHost && (originHost === forwardedHost || originHost === host));
    } catch {
      return false;
    }
  }
}
