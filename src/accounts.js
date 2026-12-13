// Accounts, wallet and coins — server-side only.
// Guest identity: a persistent player id the browser stores; no password
// yet. Stats and coins persist in a simple JSON file (data/players.json);
// no database yet. All amounts follow the roadmap coin economy
// (checklist-roadmap-fa.md §6): start 1,000; daily ladder 200→1,500 over
// a 7-day streak; rewarded ad 100 coins, max 5/day; shop is cosmetics
// only. Coins are virtual only: no cash-out, no transfer between
// players, no gambling/betting/cash-prize wording anywhere.

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync, copyFileSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { makeWallet, normalizePlayer, validPlayerId } from './player-core.js';
export * from './player-core.js';

export function createAccountsStore({ dataDir }) {
  const file = join(dataDir, 'players.json');
  const backupFile = `${file}.bak`;
  let players = new Map();
  let migrated = false;

  // Read one JSON file into the map; returns true on success.
  function loadFile(path) {
    try {
      const data = JSON.parse(readFileSync(path, 'utf8'));
      if (!data || typeof data !== 'object' || Array.isArray(data)) return false;
      const next = new Map();
      for (const [id, p] of Object.entries(data)) {
        if (p && typeof p === 'object' && p.id === id && validPlayerId(id)) {
          if (!p.publicCode) migrated = true;
          next.set(id, normalizePlayer(p));
        }
      }
      players = next;
      return true;
    } catch {
      return false;
    }
  }

  function load() {
    if (!existsSync(file)) return;
    if (loadFile(file)) {
      // Startup backup: the live file just parsed fine, so snapshot it
      // as the last-known-good copy before anything writes to it.
      try {
        copyFileSync(file, backupFile);
      } catch {
        // A failed backup is not fatal — loading continues.
      }
      return;
    }
    // The live file is corrupt — fall back to the backup instead of
    // starting empty. The corrupt file is left alone for inspection.
    if (existsSync(backupFile) && loadFile(backupFile)) {
      try {
        copyFileSync(file, `${file}.corrupt`);
      } catch {
        // ignore
      }
    } else {
      players = new Map();
    }
  }

  // Atomic save: write to a temp file in the same directory, fsync it,
  // then rename over the live file. A crash mid-write leaves either the
  // old file or the new file — never a half-written one. (rename is
  // atomic on the same filesystem.)
  function save() {
    mkdirSync(dataDir, { recursive: true });
    const tmp = `${file}.tmp`;
    writeFileSync(tmp, JSON.stringify(Object.fromEntries(players)), { encoding: 'utf8', flush: true });
    renameSync(tmp, file);
  }

  // Probe used by GET /readyz: is the store actually writable right now?
  function checkWritable() {
    try {
      mkdirSync(dataDir, { recursive: true });
      const probe = join(dataDir, '.write-probe');
      writeFileSync(probe, 'ok', 'utf8');
      unlinkSync(probe);
      return true;
    } catch {
      return false;
    }
  }

  load();
  // An existing player’s public invite code must survive even a read-only visit.
  if (migrated && players.size && checkWritable()) save();

  return makeWallet({players, save, file, backupFile, checkWritable});
}
