// Minimal RFC 6455 WebSocket server — Node built-ins only.
// The app uses text (JSON) frames only; ping/pong/close are handled.
// No external dependency: Node ships no WebSocket *server*, so the
// upgrade handshake and the frame codec live here (~200 lines).
// This file is transport only — it knows nothing about rooms or games.

import { createHash } from 'node:crypto';

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const MAX_PAYLOAD = 1024 * 1024; // 1 MB per message

export function websocketAcceptValue(key) {
  return createHash('sha1').update(key + GUID).digest('base64');
}

// Encode one server-to-client frame (FIN set, never masked).
export function encodeFrame(payload, opcode = 0x1) {
  const data = Buffer.isBuffer(payload) ? payload : Buffer.from(payload);
  let header;
  if (data.length < 126) {
    header = Buffer.from([0x80 | opcode, data.length]);
  } else if (data.length < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | opcode;
    header[1] = 126;
    header.writeUInt16BE(data.length, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | opcode;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(data.length), 2);
  }
  return Buffer.concat([header, data]);
}

// One client connection. Events: 'message' (string), 'close', 'error'.
export class WsConnection {
  constructor(socket) {
    this.socket = socket;
    this.buffer = Buffer.alloc(0);
    this.fragments = []; // payload pieces of a fragmented message
    this.fragmentOpcode = null;
    this.closed = false; // transport dead: never write again
    this.closeEmitted = false; // the 'close' event fires exactly once
    this.handlers = { message: [], close: [], error: [] };
    socket.on('data', (chunk) => this.#onData(chunk));
    socket.on('close', () => this.#onClose());
    socket.on('error', (err) => this.#emit('error', err));
  }

  on(event, fn) {
    this.handlers[event].push(fn);
    return this;
  }

  #emit(event, value) {
    for (const fn of this.handlers[event] || []) {
      try {
        fn(value);
      } catch (err) {
        // A handler throwing must not kill the socket.
        this.#emit('error', err);
      }
    }
  }

  send(text) {
    if (this.closed) return false;
    try {
      this.socket.write(encodeFrame(String(text), 0x1));
      return true;
    } catch {
      return false;
    }
  }

  ping() {
    if (this.closed) return false;
    try {
      this.socket.write(encodeFrame('', 0x9));
      return true;
    } catch {
      return false;
    }
  }

  close(code = 1000, reason = '') {
    if (this.closed) return;
    this.closed = true;
    try {
      const reasonBuf = Buffer.from(reason);
      const payload = Buffer.alloc(2 + reasonBuf.length);
      payload.writeUInt16BE(code, 0);
      reasonBuf.copy(payload, 2);
      this.socket.write(encodeFrame(payload, 0x8));
    } catch {
      // ignore: the socket may already be gone
    }
    try {
      this.socket.end();
    } catch {
      // ignore
    }
  }

  #onClose() {
    // Fires exactly once, however the socket died — including when we
    // answered a client close frame ourselves (closed is already true
    // then, but the 'close' event must still reach the room layer).
    if (this.closeEmitted) return;
    this.closeEmitted = true;
    this.closed = true;
    this.#emit('close');
  }

  #onData(chunk) {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    for (;;) {
      const frame = this.#parseFrame();
      if (frame === null) return; // need more data
      if (frame === false) {
        // Protocol violation: fail the connection (RFC 6455 §5.5).
        this.close(1002, 'protocol error');
        return;
      }
      this.#handleFrame(frame);
      if (this.closed) return;
    }
  }

  // Parse one complete frame from the buffer, or null (incomplete),
  // or false (protocol violation). Consumes the parsed bytes.
  #parseFrame() {
    const b = this.buffer;
    if (b.length < 2) return null;
    const fin = (b[0] & 0x80) !== 0;
    const opcode = b[0] & 0x0f;
    const masked = (b[1] & 0x80) !== 0;
    let len = b[1] & 0x7f;
    let offset = 2;
    if (len === 126) {
      if (b.length < 4) return null;
      len = b.readUInt16BE(2);
      offset = 4;
    } else if (len === 127) {
      if (b.length < 10) return null;
      const big = b.readBigUInt64BE(2);
      if (big > BigInt(MAX_PAYLOAD)) return false;
      len = Number(big);
      offset = 10;
    }
    if (len > MAX_PAYLOAD) return false;
    if (!masked) return false; // clients MUST mask (RFC 6455 §5.1)
    if (b.length < offset + 4) return null;
    const mask = b.subarray(offset, offset + 4);
    offset += 4;
    if (b.length < offset + len) return null;
    const payload = Buffer.from(b.subarray(offset, offset + len));
    for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i % 4];
    this.buffer = b.subarray(offset + len);
    return { fin, opcode, payload };
  }

  #handleFrame({ fin, opcode, payload }) {
    if (opcode === 0x8) {
      // Close: echo it back if we have not closed yet, then close.
      if (!this.closed) this.close(1000);
      return;
    }
    if (opcode === 0x9) {
      // Ping: reply with a pong carrying the same payload.
      if (!this.closed) {
        try {
          this.socket.write(encodeFrame(payload, 0xa));
        } catch {
          // ignore
        }
      }
      return;
    }
    if (opcode === 0xa) return; // pong: nothing to do
    if (opcode !== 0x0 && opcode !== 0x1 && opcode !== 0x2) return false;
    if (opcode === 0x2) {
      // Binary frames are not part of the app protocol.
      this.close(1003, 'binary frames not supported');
      return;
    }
    // Text or continuation.
    if (opcode === 0x1) {
      if (this.fragmentOpcode !== null) return false; // new message mid-fragment
      if (fin) {
        this.#emit('message', payload.toString('utf8'));
      } else {
        this.fragments = [payload];
        this.fragmentOpcode = 0x1;
      }
      return;
    }
    // Continuation.
    if (this.fragmentOpcode === null) return false;
    this.fragments.push(payload);
    if (fin) {
      const full = Buffer.concat(this.fragments);
      this.fragments = [];
      this.fragmentOpcode = null;
      this.#emit('message', full.toString('utf8'));
    }
  }
}

// Attach a WebSocket upgrade handler to an http.Server.
// onConnection(conn, req) is called for each accepted client.
// Requests without a valid upgrade are rejected with 400.
// When `path` is given, only upgrades to that exact path are accepted.
export function attachWebSocket(httpServer, onConnection, { path = null } = {}) {
  httpServer.on('upgrade', (req, socket, head) => {
    if (path !== null) {
      let pathname = '';
      try {
        pathname = new URL(req.url || '/', 'http://localhost').pathname;
      } catch {
        pathname = '';
      }
      if (pathname !== path) {
        socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
        socket.destroy();
        return;
      }
    }
    const key = req.headers['sec-websocket-key'];
    const upgrade = String(req.headers.upgrade || '').toLowerCase();
    const connection = String(req.headers.connection || '').toLowerCase();
    if (upgrade !== 'websocket' || !connection.includes('upgrade') || !key) {
      socket.write('HTTP/1.1 400 Bad Request\r\n\r\n');
      socket.destroy();
      return;
    }
    const accept = websocketAcceptValue(key);
    socket.write(
      'HTTP/1.1 101 Switching Protocols\r\n' +
        'Upgrade: websocket\r\n' +
        'Connection: Upgrade\r\n' +
        `Sec-WebSocket-Accept: ${accept}\r\n\r\n`,
    );
    const conn = new WsConnection(socket);
    if (head && head.length > 0) conn.buffer = Buffer.concat([conn.buffer, head]);
    try {
      onConnection(conn, req);
    } catch (err) {
      conn.close(1011, 'server error');
    }
  });
}
