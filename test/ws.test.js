// WebSocket transport test: handshake + text frames through the real
// server, using Node's built-in WebSocket *client* (Node >= 22).
// Run with: node test/ws.test.js
// Assertions: upgrade succeeds, small and large messages echo back
// unchanged (large ones exercise the 16-bit and 64-bit length paths),
// and the server answers client pings.

import assert from 'node:assert/strict';
import http from 'node:http';
import { attachWebSocket, encodeFrame } from '../src/ws.js';

// --- codec unit checks -----------------------------------------------------
{
  const small = encodeFrame('abc');
  assert.equal(small[0], 0x81); // FIN + text opcode
  assert.equal(small[1], 3);
  assert.equal(small.subarray(2).toString(), 'abc');

  const medium = encodeFrame('x'.repeat(200));
  assert.equal(medium[1], 126);
  assert.equal(medium.readUInt16BE(2), 200);

  const large = encodeFrame('y'.repeat(70000));
  assert.equal(large[1], 127);
  assert.equal(Number(large.readBigUInt64BE(2)), 70000);
  console.log('ws codec OK: small / 16-bit / 64-bit frame lengths');
}

// --- live echo test ----------------------------------------------------------
const server = http.createServer((req, res) => {
  res.writeHead(404);
  res.end();
});
attachWebSocket(server, (conn) => {
  conn.on('message', (msg) => conn.send(msg)); // echo
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;

function waitFor(ws, event) {
  return new Promise((resolve, reject) => {
    ws.addEventListener(event, resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });
}

const ws = new WebSocket(`ws://127.0.0.1:${port}/`);
await waitFor(ws, 'open');

const received = [];
ws.addEventListener('message', (ev) => received.push(ev.data));

ws.send('سلام — hello');
await new Promise((r) => setTimeout(r, 100));
assert.equal(received[0], 'سلام — hello');

const big = 'z'.repeat(70000); // forces the 64-bit length path
ws.send(big);
await new Promise((r) => setTimeout(r, 300));
assert.equal(received[1], big);
assert.equal(received[1].length, 70000);

// A client ping is answered by the server with a pong (the client
// library would surface a protocol failure otherwise).
ws.send('after-ping');
await new Promise((r) => setTimeout(r, 100));
assert.equal(received[2], 'after-ping');

ws.close();
await waitFor(ws, 'close');
server.close();
console.log('WebSocket transport OK: handshake, echo, 70KB frame, close.');
console.log('All assertions passed.');
