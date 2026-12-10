// Lobby — the set of live rooms. Transport-agnostic: it only creates
// Room objects and hands out invite codes; the server layer wires the
// WebSocket `send` functions into the seats.
// With an accounts store, the lobby also settles matches: when a room
// reports matchDone, the entry-fee pot is paid out and every seated
// human gets a fresh profile (coins, stats, achievements).

import { Room, randomCode } from './room.js';
import { ENTRY_FEES } from './accounts.js';
import { teamOf as engineTeamOf } from './shelem.js';

function randomId() {
  const chars = 'abcdef0123456789';
  let id = '';
  for (let i = 0; i < 8; i++) id += chars[Math.floor(Math.random() * chars.length)];
  return id;
}

export class Lobby {
  constructor({ roomOpts = {}, accounts = null } = {}) {
    this.rooms = new Map(); // id -> Room
    this.roomOpts = roomOpts;
    this.accounts = accounts;
  }

  create({ game, isPrivate, entryFee = 0, mode = 'voice', botLevel = 'normal' }) {
    const id = randomId();
    // Private rooms get a 5-letter invite code; public rooms get one too
    // (harmless — the code is only shown to players inside the room).
    let code = randomCode();
    while ([...this.rooms.values()].some((r) => r.code === code)) {
      code = randomCode();
    }
    const fee = ENTRY_FEES.includes(Number(entryFee)) ? Number(entryFee) : 0;
    const room = new Room({
      id,
      code,
      game,
      isPrivate,
      entryFee: fee,
      mode: mode === 'silent' ? 'silent' : 'voice',
      botLevel,
      opts: {
        ...this.roomOpts,
        accounts: this.accounts,
        onMatchEnd: (r) => this.settleRoom(r),
      },
    });
    this.rooms.set(id, room);
    return room;
  }

  get(id) {
    return this.rooms.get(id) || null;
  }

  getByCode(code) {
    const needle = String(code || '').toUpperCase().trim();
    for (const room of this.rooms.values()) {
      if (room.code === needle) return room;
    }
    return null;
  }

  // Pay out the pot and refresh every seated human's profile. Called
  // exactly once per match (the room guards with its `settled` flag).
  settleRoom(room) {
    if (!this.accounts) return null;
    const winnerTeam = room.matchWinnerTeam();
    if (winnerTeam === null) return null;
    const seats = room.seats.map((s) => ({
      playerId: s.playerId,
      team: engineTeamOf(s.seat),
      paid: s.paid,
      stillHuman: !s.isBot,
    }));
    const result = this.accounts.settleMatch({
      entryFee: room.entryFee,
      winnerTeam,
      seats,
    });
    // Push the fresh profile (and the coin result) to every human still
    // connected at the table.
    const wonById = new Map(result.winners.map((w) => [w.playerId, w.amount]));
    for (const seat of room.seats) {
      if (seat.isBot || !seat.connected || !seat.send || !seat.playerId) continue;
      try {
        const profile = this.accounts.publicProfile(seat.playerId);
        const won = wonById.get(seat.playerId);
        const coinsNotice =
          won === undefined
            ? null
            : result.rake > 0
              ? `+${won} سکه بردی! (۱۰٪ حق میز: ${result.rake} سکه)`
              : `+${won} سکه بردی!`;
        seat.send({
          type: 'profile',
          profile,
          coinsNotice,
        });
      } catch {
        // A broken socket is detached by the server layer on close.
      }
    }
    return result;
  }

  // Public waiting rooms with open seats, newest first.
  listPublic() {
    return [...this.rooms.values()]
      .filter((r) => !r.isPrivate && r.status === 'waiting' && r.openSeats() > 0)
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((r) => r.publicInfo());
  }

  remove(id) {
    const room = this.rooms.get(id);
    if (!room) return;
    room.destroy();
    this.rooms.delete(id);
  }

  // Drop rooms with no humans that have sat idle for a while, so a
  // long-running server does not accumulate dead tables.
  prune({ idleMs = 10 * 60 * 1000 } = {}) {
    const now = Date.now();
    for (const [id, room] of [...this.rooms.entries()]) {
      if (room.humanCount() === 0 && now - room.createdAt > idleMs) {
        this.remove(id);
      }
    }
  }
}
