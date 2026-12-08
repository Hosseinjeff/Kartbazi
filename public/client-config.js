// Client-side config — derived from the page origin and GET /api/config.
// The WebSocket URL follows the page: ws:// on http, wss:// on https, so
// the same pages work on localhost and on a TLS server without edits.
// The TURN list comes from the server config (own coturn over TLS on
// 443 at deploy time; empty locally — the mesh then works on LAN with
// host candidates only). No secret is ever in here: TURN credentials
// and LiveKit keys are never served to the browser.

export function wsUrl() {
  const scheme = location.protocol === 'https:' ? 'wss://' : 'ws://';
  return `${scheme}${location.host}/ws`;
}

// Fetch the public server config. Never throws and never blocks the page
// for long: on any failure the mesh defaults (no TURN) apply.
export async function loadClientConfig(timeoutMs = 2000) {
  const fallback = { iceServers: [], livekitUrl: null };
  try {
    const res = await fetch('/api/config', { signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) return fallback;
    const c = await res.json();
    return {
      iceServers: Array.isArray(c.iceServers) ? c.iceServers : [],
      livekitUrl: typeof c.livekitUrl === 'string' ? c.livekitUrl : null,
    };
  } catch {
    return fallback;
  }
}
