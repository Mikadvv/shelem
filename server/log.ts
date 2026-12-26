import fs from 'node:fs';
import path from 'node:path';

/**
 * Shelem Live — lightweight, bounded, per-channel JSON-lines logger.
 *
 *  - One file per channel inside `<data dir>/logs/` (session.log, room.log, …).
 *  - Hard size cap per file + rotation (default 2 MB × 3 files per channel),
 *    so a busy server can never fill the disk.
 *  - Channels can be switched off without touching code:
 *      env  SHELEM_LOG_CHANNELS="session,room,security,media,support"   (whitelist)
 *      env  SHELEM_LOG_DISABLED="dev,media"                             (blacklist)
 *      file <data dir>/log-config.json  { "channels": { "dev": false }, "maxBytes": …, "maxFiles": … }
 *  - Optional per-event throttling (`throttleMs`) so spammy events can't flood a file.
 *  - Logging is fail-safe: any IO error is swallowed so it can never crash the API.
 */

export type LogChannel = 'session' | 'room' | 'security' | 'media' | 'support' | 'dev';

export const ALL_LOG_CHANNELS: LogChannel[] = ['session', 'room', 'security', 'media', 'support', 'dev'];

export interface LogFields {
  [key: string]: unknown;
}

interface ResolvedConfig {
  channels: Record<LogChannel, boolean>;
  maxBytes: number;
  maxFiles: number;
}

export interface ShelemLogger {
  dir: string;
  log(channel: LogChannel, event: string, fields?: LogFields, opts?: { throttleMs?: number }): void;
  isEnabled(channel: LogChannel): boolean;
  config: ResolvedConfig;
}

function defaultChannels(): Record<LogChannel, boolean> {
  return { session: true, room: true, security: true, media: true, support: true, dev: true };
}

function resolveConfig(dataDir: string): ResolvedConfig {
  const cfg: ResolvedConfig = {
    channels: defaultChannels(),
    maxBytes: 2 * 1024 * 1024,
    maxFiles: 3,
  };
  // 1) JSON config file (hand-editable, read once at boot)
  try {
    const cfgPath = path.join(dataDir, 'log-config.json');
    if (fs.existsSync(cfgPath)) {
      const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as {
        channels?: Record<string, boolean>;
        maxBytes?: number;
        maxFiles?: number;
      };
      if (raw && typeof raw === 'object') {
        for (const ch of ALL_LOG_CHANNELS) {
          if (raw.channels && typeof raw.channels[ch] === 'boolean') cfg.channels[ch] = raw.channels[ch];
        }
        if (typeof raw.maxBytes === 'number' && raw.maxBytes >= 64 * 1024) cfg.maxBytes = Math.round(raw.maxBytes);
        if (typeof raw.maxFiles === 'number' && raw.maxFiles >= 1 && raw.maxFiles <= 20) {
          cfg.maxFiles = Math.round(raw.maxFiles);
        }
      }
    }
  } catch {
    // ignore corrupt config, use defaults
  }
  // 2) env whitelist / blacklist (override)
  const white = String(process.env.SHELEM_LOG_CHANNELS || '').trim();
  if (white) {
    const set = new Set(white.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean));
    for (const ch of ALL_LOG_CHANNELS) cfg.channels[ch] = set.has(ch);
  }
  const black = String(process.env.SHELEM_LOG_DISABLED || '').trim();
  if (black) {
    const set = new Set(black.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean));
    for (const ch of ALL_LOG_CHANNELS) {
      if (set.has(ch)) cfg.channels[ch] = false;
    }
  }
  return cfg;
}

function rotate(file: string, maxFiles: number): void {
  try {
    for (let i = maxFiles - 1; i >= 1; i--) {
      const from = `${file}.${i}`;
      const to = `${file}.${i + 1}`;
      if (fs.existsSync(from)) fs.renameSync(from, to);
    }
    if (fs.existsSync(file)) fs.renameSync(file, `${file}.1`);
  } catch {
    // rotation is best-effort
  }
}

export function createLogger(opts: { dataDir: string }): ShelemLogger {
  const dir = path.join(opts.dataDir, 'logs');
  const config = resolveConfig(opts.dataDir);
  const throttle = new Map<string, number>();
  let dirReady = false;

  const ensureDir = () => {
    if (dirReady) return;
    try {
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true, mode: 0o750 });
      dirReady = true;
    } catch {
      // will retry on next write
    }
  };

  const log: ShelemLogger['log'] = (channel, event, fields, logOpts) => {
    try {
      if (!config.channels[channel]) return;
      const throttleMs = logOpts && logOpts.throttleMs ? logOpts.throttleMs : 0;
      const now = Date.now();
      if (throttleMs > 0) {
        const key = `${channel}:${event}`;
        const last = throttle.get(key) || 0;
        if (now - last < throttleMs) return;
        throttle.set(key, now);
        if (throttle.size > 500) throttle.clear();
      }
      ensureDir();
      const file = path.join(dir, `${channel}.log`);
      const entry: Record<string, unknown> = { t: new Date(now).toISOString(), ch: channel, ev: event };
      if (fields) {
        for (const [k, v] of Object.entries(fields)) {
          if (v !== undefined) entry[k] = v;
        }
      }
      const line = JSON.stringify(entry) + '\n';
      try {
        const st = fs.statSync(file);
        if (st.size + line.length > config.maxBytes) rotate(file, config.maxFiles);
      } catch {
        // file doesn't exist yet
      }
      fs.appendFileSync(file, line, { encoding: 'utf8', mode: 0o640 });
    } catch {
      // never let logging break the server
    }
  };

  return {
    dir,
    log,
    isEnabled: (channel: LogChannel) => Boolean(config.channels[channel]),
    config,
  };
}

/** Short, safe summary of an express request for log lines. */
export function reqMeta(req: {
  headers?: Record<string, unknown>;
  ip?: string;
  socket?: { remoteAddress?: string };
  originalUrl?: string;
  method?: string;
}): LogFields {
  const h = req.headers || {};
  const xf = typeof h['x-forwarded-for'] === 'string' ? String(h['x-forwarded-for']) : '';
  const ip = (xf.split(',')[0] || '').trim() || req.ip || req.socket?.remoteAddress || '';
  const ua = typeof h['user-agent'] === 'string' ? String(h['user-agent']) : '';
  return {
    ip: ip.replace(/^::ffff:/, ''),
    ua: ua.slice(0, 140),
    method: req.method,
    path: String(req.originalUrl || '').split('?')[0],
  };
}
