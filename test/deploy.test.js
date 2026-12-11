// Deployment-readiness tests: config defaults, /healthz + /readyz +
// /api/config, atomic store writes surviving a kill -9 mid-write, and
// backup fallback when the live store is corrupt. Docker files are
// checked by inspection here (no Docker on this machine — see the note
// at the bottom); run `docker compose config -q` on the deploy host.
// Run with: node test/deploy.test.js

import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig } from '../src/config.js';
import { createAccountsStore } from '../src/accounts.js';
import { createGameServer } from '../server.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// --- 1. config: local defaults, env overrides, no secret leaks --------------
{
  const def = loadConfig({});
  assert.equal(def.port, 8080, 'default port 8080');
  assert.equal(def.host, '0.0.0.0', 'default host 0.0.0.0');
  assert.deepEqual(def.iceServers, [], 'no TURN by default — mesh works locally');
  assert.equal(def.livekitUrl, '', 'no LiveKit by default');
  assert.ok(def.dataDir.endsWith('data'), 'default data dir');

  const env = loadConfig({
    PORT: '9000',
    HOST: '127.0.0.1',
    TURN_URL: 'turns:turn.example.com:443',
    TURN_USERNAME: 'turnuser',
    TURN_PASSWORD: 's3cret-turn-password',
    LIVEKIT_URL: 'wss://livekit.example.com',
  });
  assert.equal(env.port, 9000);
  assert.equal(env.host, '127.0.0.1');
  assert.deepEqual(env.iceServers, [
    { urls: 'turns:turn.example.com:443', username: 'turnuser', credential: 's3cret-turn-password' },
  ]);
  assert.equal(env.livekitUrl, 'wss://livekit.example.com');
  const pub = env.publicConfig();
  assert.equal(JSON.stringify(pub).includes('s3cret-turn-password'), false, 'password never in public config');
  assert.equal(pub.iceServers[0].urls, 'turns:turn.example.com:443');
  assert.equal(pub.iceServers[0].username, 'turnuser');
  assert.equal(pub.livekitUrl, 'wss://livekit.example.com');
  console.log('config OK: defaults + env overrides + no secret in public config');
}

// --- 2. live server: /healthz, /readyz, /api/config -------------------------
{
  const { ready, close } = createGameServer({ port: 0 });
  const port = await ready;
  const base = `http://127.0.0.1:${port}`;

  const health = await fetch(`${base}/healthz`);
  assert.equal(health.status, 200, '/healthz 200');
  const h = await health.json();
  assert.equal(h.status, 'ok');
  assert.equal(typeof h.uptime, 'number');
  assert.equal(typeof h.rooms, 'number');
  assert.equal(typeof h.players, 'number');
  assert.equal(typeof h.startedAt, 'string');

  const readyRes = await fetch(`${base}/readyz`);
  assert.equal(readyRes.status, 200, '/readyz 200');
  const r = await readyRes.json();
  assert.equal(r.status, 'ok');
  assert.equal(r.store, 'writable');

  const cfgRes = await fetch(`${base}/api/config`);
  assert.equal(cfgRes.status, 200, '/api/config 200');
  const c = await cfgRes.json();
  assert.ok(Array.isArray(c.iceServers), 'iceServers is an array');
  assert.equal(JSON.stringify(c).includes('TURN_PASSWORD'), false, 'no password field in /api/config');
  assert.equal('livekitUrl' in c, true);

  const handoffRes = await fetch(`${base}/handoff.md`);
  assert.equal(handoffRes.status, 200, '/handoff.md 200');
  assert.match(handoffRes.headers.get('content-type'), /text\/markdown/);
  assert.match(await handoffRes.text(), /^# یادداشت تحویل/m);
  const handoffPage = await fetch(`${base}/handoff.html`);
  assert.equal(handoffPage.status, 200, '/handoff.html 200');
  assert.match(await handoffPage.text(), /handoff\.md/);

  console.log('health OK: /healthz + /readyz + /api/config + public handoff');
  await close();
}

// --- 3. crash safety: kill -9 mid-write must not corrupt the store ---------
{
  const dir = mkdtempSync(join(tmpdir(), 'pasur-crash-'));
  const writer = `
    import { createAccountsStore } from ${JSON.stringify(new URL('../src/accounts.js', import.meta.url).href)};
    const store = createAccountsStore({ dataDir: ${JSON.stringify(dir)} });
    const p = store.getOrCreate('crashtest-player', 'تست');
    let n = 0;
    // Tight save loop: every iteration rewrites players.json atomically.
    while (true) { store.credit(p.id, 1); n++; }
  `;
  const child = spawn(process.execPath, ['--input-type=module', '-e', writer], {
    stdio: 'ignore',
  });
  await sleep(600); // let it write many times
  child.kill('SIGKILL');
  await new Promise((resolve) => child.on('exit', resolve));

  // The store must reopen cleanly: valid JSON, player present, sane coins.
  const raw = readFileSync(join(dir, 'players.json'), 'utf8');
  const parsed = JSON.parse(raw); // throws if half-written
  assert.ok(parsed['crashtest-player'], 'player survived the kill');
  assert.equal(typeof parsed['crashtest-player'].coins, 'number');
  assert.ok(parsed['crashtest-player'].coins >= 1000, 'coins never went backwards');
  const store2 = createAccountsStore({ dataDir: dir });
  const p2 = store2.get('crashtest-player');
  assert.ok(p2 && p2.coins === parsed['crashtest-player'].coins, 'reopened store matches the file');
  assert.ok(existsSync(join(dir, 'players.json.bak')), 'startup backup exists');
  rmSync(dir, { recursive: true, force: true });
  console.log('crash OK: kill -9 mid-write left a valid store (coins intact)');
}

// --- 4. corrupt live file falls back to the backup ---------------------------
{
  const dir = mkdtempSync(join(tmpdir(), 'pasur-corrupt-'));
  const store = createAccountsStore({ dataDir: dir });
  const p = store.getOrCreate('backup-player', 'بکاپ');
  store.credit(p.id, 250); // 1250 coins, saved
  // Reopen once so a good .bak is written at startup.
  createAccountsStore({ dataDir: dir });
  // Now corrupt the live file.
  writeFileSync(join(dir, 'players.json'), '{ this is not json !!!', 'utf8');
  const recovered = createAccountsStore({ dataDir: dir });
  const rp = recovered.get('backup-player');
  assert.ok(rp, 'player recovered from backup');
  assert.equal(rp.coins, 1250, 'backup coins match the last good save');
  assert.ok(existsSync(join(dir, 'players.json.corrupt')), 'corrupt file kept for inspection');
  rmSync(dir, { recursive: true, force: true });
  console.log('backup OK: corrupt store recovered from players.json.bak');
}

// --- 5. Docker files: parse by inspection (no Docker on this machine) -------
{
  const dockerfile = readFileSync(new URL('../Dockerfile', import.meta.url), 'utf8');
  for (const line of [
    'FROM node:22-slim',
    'USER node',
    'EXPOSE 8080',
    'HEALTHCHECK',
    '/healthz',
    'CMD ["node", "server.js"]',
  ]) {
    assert.ok(dockerfile.includes(line), `Dockerfile must contain: ${line}`);
  }
  assert.ok(/^USER node$/m.test(dockerfile), 'Dockerfile must run as the non-root node user');
  assert.equal(/^USER root$/m.test(dockerfile), false, 'Dockerfile must not run as root');

  const compose = readFileSync(new URL('../docker-compose.yml', import.meta.url), 'utf8');
  for (const line of ['services:', 'game:', 'build: .', 'ports:', '"8080:8080"', 'pasur-data:/app/data', 'restart: unless-stopped']) {
    assert.ok(compose.includes(line), `docker-compose.yml must contain: ${line}`);
  }
  assert.equal(compose.includes('livekit'), false, 'compose runs the game alone (no LiveKit yet)');

  const envExample = readFileSync(new URL('../.env.example', import.meta.url), 'utf8');
  for (const key of ['PORT=', 'HOST=', 'DATA_DIR=', 'TURN_URL=', 'LIVEKIT_URL=']) {
    assert.ok(envExample.includes(key), `.env.example must document ${key}`);
  }

  // If Docker exists on this machine, validate the compose file for real.
  const dockerExists = await new Promise((resolve) => {
    execFile('docker', ['--version'], (err) => resolve(!err));
  });
  if (dockerExists) {
    await new Promise((resolve, reject) => {
      execFile('docker', ['compose', 'config', '-q'], { cwd: new URL('..', import.meta.url).pathname }, (err) => {
        if (err) reject(new Error(`docker compose config failed: ${err.message}`));
        else resolve();
      });
    });
    console.log('docker OK: `docker compose config -q` passed');
  } else {
    console.log('docker NOTE: no Docker on this machine — files verified by inspection only; run `docker compose config -q` on the deploy host');
  }
}

console.log('Deploy tests OK: config, health endpoints, crash safety, backup, Docker files.');
