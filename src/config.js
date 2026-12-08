// Central configuration — every host, port and URL the game needs lives
// here, read from the environment. Nothing is hardcoded elsewhere.
// Local defaults keep `npm start` working exactly as before; on a server,
// set the variables (see .env.example) or pass them to Docker.
//
// Env vars:
//   PORT            HTTP/WebSocket port            (default 8080)
//   HOST            bind address                   (default 0.0.0.0 —
//                                                   reachable on LAN and
//                                                   in Docker; localhost
//                                                   still works)
//   DATA_DIR        player store directory         (default ./data)
//   WS_PUBLIC_URL   public WebSocket URL shown to clients (optional —
//                                                   clients derive it from
//                                                   the page origin when unset)
//   TURN_URL        own TURN server, e.g. turns:turn.example.com:443
//                                                   (TURN over TLS on TCP 443
//                                                   — the only TURN flavour
//                                                   that survives restricted
//                                                   networks in Iran; see the
//                                                   research notes). Empty =
//                                                   mesh works on LAN only.
//   TURN_USERNAME / TURN_PASSWORD — TURN long-term credentials.
//                                                   NEVER commit real ones;
//                                                   leave empty locally.
//   LIVEKIT_URL     self-hosted LiveKit URL, e.g. wss://livekit.example.com
//                                                   (placeholder until the
//                                                   LiveKit server is deployed;
//                                                   the mesh transport is used
//                                                   while this is empty)
//   LIVEKIT_API_KEY / LIVEKIT_API_SECRET — LiveKit server keys; never
//                                                   shipped to the browser.

import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(join(fileURLToPath(import.meta.url), '..', '..'));

function num(v, fallback) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export function loadConfig(env = process.env) {
  const turnUrl = String(env.TURN_URL || '').trim();
  const turnUsername = String(env.TURN_USERNAME || '').trim();
  const turnPassword = String(env.TURN_PASSWORD || '').trim();
  const iceServers = [];
  if (turnUrl) {
    const server = { urls: turnUrl };
    if (turnUsername) server.username = turnUsername;
    if (turnPassword) server.credential = turnPassword;
    iceServers.push(server);
  }
  return Object.freeze({
    root: ROOT,
    port: num(env.PORT, 8080),
    host: String(env.HOST || '0.0.0.0').trim() || '0.0.0.0',
    dataDir: env.DATA_DIR ? resolve(String(env.DATA_DIR)) : join(ROOT, 'data'),
    wsPublicUrl: String(env.WS_PUBLIC_URL || '').trim(),
    turnUrl,
    turnUsername,
    // The password is kept server-side only; it is never sent to the
    // browser — /api/config returns the username + URL only when a
    // TURN server is configured, and the client still needs a credential
    // strategy (see DEPLOY.md: short-lived TURN credentials from the
    // server at deploy time; locally the mesh needs none).
    turnPassword,
    livekitUrl: String(env.LIVEKIT_URL || '').trim(),
    iceServers: Object.freeze(iceServers),
    // What the browser may see (no secrets, no passwords).
    publicConfig() {
      return {
        wsPublicUrl: this.wsPublicUrl || null,
        iceServers: this.iceServers.map((s) => ({
          urls: s.urls,
          username: s.username || undefined,
        })),
        livekitUrl: this.livekitUrl || null,
      };
    },
  });
}

export const config = loadConfig();
export default config;
