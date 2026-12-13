// Multiplayer room — one table of Shelem or Hokm (4 seats).
// Transport-agnostic: each seat holds a `send(msg)` function injected by
// the server layer (a WebSocket in production, a recording stub in tests).
// The room owns the engine, the bot driver, the turn timer, reconnect
// tokens and bot substitution. Clients never see other players' cards:
// every state broadcast is censored per seat.
//
// Design notes (precision first):
// - All moves go through the engine, which throws on anything illegal;
//   the room never trusts a client message.
// - A disconnected human's seat is kept (token stays valid) and a bot
//   plays for them until they reconnect; a human who *leaves* gives the
//   seat to a bot permanently.
// - The turn timer (30 s) auto-plays by bot; bots act after a short
//   human-like pause so the table does not feel instant.

import { randomBytes, randomInt } from 'node:crypto';
import { ShelemGame, cardId, teamOf } from './shelem.js';
import { HokmGame } from './hokm.js';
import { botMove, BOT_LEVELS, LEVEL_FA } from './bot.js';
import { hokmBotMove } from './hokmBot.js';
import { RAKE_RATE, levelFor } from './accounts.js';
import {
  CHAT_MAX_LEN, STICKERS_VIP,
  CHAT_RATE_MS,
  GIFT_RATE_MS,
  VOICE_PAYLOAD_MAX_LEN,
  filterProfanity,
  giftById,
  giftCatalog,
  isGiftId,
} from './social.js';

export const TURN_MS = 30000; // a human's turn expires after 30 s
export const NEXT_HAND_DELAY_MS = 8000; // pause on the result screen
export const REDEAL_DELAY_MS = 1500;
export const BOT_DELAY_MIN_MS = 700;
export const BOT_DELAY_MAX_MS = 1200;
export const DISCONNECTED_BOT_DELAY_MS = 1500; // bot steps in for a lost player
export const RECONNECT_WINDOW_MS = 10 * 60 * 1000; // seat reserved 10 min

const BOT_NAMES = { 0: 'بات ۱', 1: 'بات ۲', 2: 'بات ۳', 3: 'بات ۴' };
const GAME_FA = { shelem: 'شلم', hokm: 'حکم' };
export const ROOM_MODES = ['silent', 'voice'];
const MODE_FA = { silent: 'سکوت', voice: 'ویس‌چت' };

function randomToken() {
  return randomBytes(24).toString('base64url');
}

function randomCode() {
  // 5 letters, no I/O (easy to read aloud over voice chat).
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  let code = '';
  for (let i = 0; i < 5; i++) {
    code += letters[randomInt(letters.length)];
  }
  return code;
}

function botDelayMs() {
  return BOT_DELAY_MIN_MS + Math.random() * (BOT_DELAY_MAX_MS - BOT_DELAY_MIN_MS);
}

function shuffleRandom() {
  return randomInt(2 ** 32) / 2 ** 32;
}

export class Room {
  constructor({ id, code, game, isPrivate, entryFee = 0, mode = 'voice', botLevel = 'normal', opts = {} }) {
    if (game !== 'shelem' && game !== 'hokm') throw new Error(`unknown game ${game}`);
    this.id = id;
    this.code = code;
    this.game = game;
    this.isPrivate = Boolean(isPrivate);
    this.entryFee = Number(entryFee) || 0;
    // 'silent' tables allow no chat and no voice (server-enforced);
    // gifts stay allowed in both modes.
    this.mode = mode === 'silent' ? 'silent' : 'voice';
    this.accounts = opts.accounts || null; // charge/refund/settle (null = free tables only)
    this.onMatchEnd = opts.onMatchEnd || null;
    this.settled = false; // the pot is paid out exactly once per match
    this.status = 'waiting'; // 'waiting' | 'playing' | 'finished'
    this.createdAt = Date.now();
    this.engine = null;
    this.seats = [0, 1, 2, 3].map((seat) => ({
      seat,
      name: BOT_NAMES[seat],
      isBot: true,
      token: null,
      send: null,
      connected: false,
      voiceReady: false,
      disconnectedAt: null,
      playerId: null,
      paidPlayerId: null,
      blocked: new Set(), // seats whose chat/voice this viewer has blocked
    }));
    this.hostSeat = null; // the room creator; only the host can mute a seat
    this.mutedSeats = new Set(); // host-muted seats: no chat, no voice out
    this.moderationLog = []; // reports + mutes, this table session only
    this.chatLog = []; // table chat, this session only (max 50)
    this.chatLastAt = [0, 0, 0, 0]; // per-seat rate limit timestamps
    this.giftLastAt = [0, 0, 0, 0];
    this.lastTrick = null; // { plays, winner } — shown once, for the collect animation
    this.turnDeadline = null;
    this.nextHandAt = null;
    this.lastNotice = null; // short Persian note shown with the next state
    this.timers = new Set();
    this.destroyed = false;
    // Bot strength for the seats nobody fills: easy (random among the legal
    // moves), normal (the plain heuristics) or hard (partner-aware play).
    this.botLevel = BOT_LEVELS.includes(botLevel) ? botLevel : 'normal';
    this.opts = {
      turnMs: opts.turnMs ?? TURN_MS,
      nextHandDelayMs: opts.nextHandDelayMs ?? NEXT_HAND_DELAY_MS,
      redealDelayMs: opts.redealDelayMs ?? REDEAL_DELAY_MS,
      botDelayMs: opts.botDelayMs ?? null, // null = random human-like pause
      disconnectedBotDelayMs: opts.disconnectedBotDelayMs ?? DISCONNECTED_BOT_DELAY_MS,
    };
  }

  // -- seats ---------------------------------------------------------------
  humanCount() {
    return this.seats.filter((s) => !s.isBot).length;
  }

  openSeats() {
    return this.seats.filter((s) => s.isBot).length;
  }

  matchWinnerTeam() {
    return this.engine ? (this.engine.matchWinnerTeam ?? null) : null;
  }

  // A human takes the first free (bot) seat. Returns { seat, token }.
  // With an entry fee, the fee is charged here (after a free seat is
  // found, so a failed join never takes coins). A fee table needs a
  // player id and an accounts store; free tables work without either.
  addHuman(name, send, playerId = null) {
    if (this.status !== 'waiting') throw new Error('this table already started');
    if (playerId && this.seats.some((s) => s.playerId === playerId)) {
      throw new Error('account already at this table');
    }
    const seat = this.seats.find((s) => s.isBot);
    if (!seat) throw new Error('this table is full');
    if (this.entryFee > 0) {
      if (!playerId) throw new Error('account required');
      if (!this.accounts) throw new Error('account required');
      this.accounts.charge(playerId, this.entryFee);
    }
    seat.isBot = false;
    seat.name = String(name || 'بازیکن').slice(0, 24) || 'بازیکن';
    seat.token = randomToken();
    seat.send = send;
    seat.connected = true;
    seat.disconnectedAt = null;
    seat.voiceReady = false;
    seat.playerId = playerId;
    seat.paidPlayerId = this.entryFee > 0 ? playerId : null;
    seat.blocked = new Set(); // a fresh seat starts with no blocks
    if (this.hostSeat === null) this.hostSeat = seat.seat; // creator is host
    this.broadcast();
    return { seat: seat.seat, token: seat.token };
  }

  // A disconnected player returns with their token and takes the seat back.
  rejoin(token, send) {
    this.expireDisconnected();
    const seat = this.seats.find((s) => !s.isBot && s.token === token);
    if (!seat) return null;
    const previousSend = seat.send;
    seat.send = send;
    seat.connected = true;
    seat.disconnectedAt = null;
    seat.voiceReady = false;
    if (previousSend && previousSend !== send) previousSend({ type: 'sessionReplaced' });
    this.#drive(); // their turn may be waiting on the bot
    return { seat: seat.seat, token: seat.token };
  }

  detach(seatIndex) {
    const seat = this.seats[seatIndex];
    if (!seat || seat.isBot) return;
    seat.send = null;
    seat.connected = false;
    seat.voiceReady = false;
    seat.disconnectedAt = Date.now();
    this.lastNotice = `${seat.name} از بازی خارج شد؛ بات به‌جای او بازی می‌کند.`;
    this.#drive(); // the bot steps in for this seat's turns
  }

  expireDisconnected(now = Date.now()) {
    for (const seat of this.seats) {
      if (seat.disconnectedAt !== null && now - seat.disconnectedAt >= RECONNECT_WINDOW_MS) {
        this.leave(seat.seat);
      }
    }
  }

  // A deliberate leave: the seat becomes a bot for good. Leaving
  // before the match starts refunds the entry fee; leaving mid-match
  // forfeits it (the pot is already committed).
  leave(seatIndex) {
    const seat = this.seats[seatIndex];
    if (!seat || seat.isBot) return;
    if (seat.paidPlayerId && this.status === 'waiting') {
      this.accounts.credit(seat.paidPlayerId, this.entryFee);
      seat.paidPlayerId = null;
    }
    const leavingName = seat.name;
    seat.isBot = true;
    seat.name = BOT_NAMES[seatIndex];
    seat.token = null;
    seat.send = null;
    seat.connected = false;
    seat.voiceReady = false;
    seat.disconnectedAt = null;
    seat.playerId = null;
    seat.blocked = new Set();
    // A bot seat can hold no blocks and no mute; a leaving host passes
    // the host role to the lowest remaining human seat.
    this.mutedSeats.delete(seatIndex);
    for (const s of this.seats) s.blocked.delete(seatIndex);
    if (this.hostSeat === seatIndex) {
      const next = this.seats.find((s) => !s.isBot);
      this.hostSeat = next ? next.seat : null;
    }
    this.lastNotice = `${leavingName} میز را ترک کرد و بات جایش را گرفت.`;
    this.#drive();
  }

  setVoiceReady(seatIndex, ready) {
    const seat = this.seats[seatIndex];
    if (this.mode === 'silent' || !seat?.connected || seat.isBot || seat.voiceReady === ready) return;
    seat.voiceReady = ready;
    this.broadcast();
  }

  // -- table social: chat, gifts, voice signalling, moderation -----------
  // Chat is table-only and session-only. The server filters profanity,
  // rate-limits, and never delivers a message to a viewer who blocked
  // the sender. Returns the delivered (filtered) text.
  sendChat(seatIndex, rawText) {
    const seat = this.seats[seatIndex];
    if (!seat || seat.isBot || !seat.connected) throw new Error('not at table');
    if (this.mode === 'silent') throw new Error('silent table');
    if (this.mutedSeats.has(seatIndex)) throw new Error('muted by host');
    const text = String(rawText ?? '').trim();
    if (!text) throw new Error('empty chat');
    const sticker = /^\[نشان ([a-z-]+)\]$/.exec(text)?.[1];
    if (STICKERS_VIP.includes(sticker) && !(this.accounts?.get(seat.playerId)?.stickers?.vipUntil > Date.now())) {
      throw new Error('برای این شکلک باید بستهٔ ویژه فعال باشد.');
    }
    if (text.length > CHAT_MAX_LEN) throw new Error('chat too long');
    const now = Date.now();
    if (now - this.chatLastAt[seatIndex] < CHAT_RATE_MS) {
      throw new Error('chat rate limited');
    }
    this.chatLastAt[seatIndex] = now;
    const { text: clean } = filterProfanity(text);
    const entry = { seat: seatIndex, name: seat.name, text: clean, time: now };
    this.chatLog.push(entry);
    if (this.chatLog.length > 50) this.chatLog.shift();
    for (const viewer of this.seats) {
      if (viewer.isBot || !viewer.connected || !viewer.send) continue;
      if (viewer.blocked.has(seatIndex)) continue; // viewer blocked sender
      try {
        viewer.send({ type: 'chat', ...entry });
      } catch {
        // ignore a broken socket; the server layer detaches it on close
      }
    }
    return clean;
  }

  // The last 20 chat lines, sent once to a player who just sat down.
  sendChatHistory(seatIndex) {
    const seat = this.seats[seatIndex];
    if (!seat || seat.isBot || !seat.connected || !seat.send) return;
    try {
      seat.send({
        type: 'chatHistory',
        messages: this.chatLog.slice(-20).filter((m) => !seat.blocked.has(m.seat)),
      });
    } catch {
      // ignore
    }
  }

  // A cosmetic gift to another human at the table. Free gifts (price 0)
  // cost nothing. A priced gift charges the SENDER via the accounts
  // store — the coins go nowhere (a sink) and the recipient receives
  // no coins. Without an accounts store (or without an account on this
  // seat) only free gifts are allowed. Shows as a floating animation
  // over the target's avatar.
  sendGift(fromSeat, toSeat, giftId) {
    const from = this.seats[fromSeat];
    if (!from || from.isBot || !from.connected) throw new Error('not at table');
    if (this.mutedSeats.has(fromSeat)) throw new Error('muted by host');
    if (!Number.isInteger(toSeat) || toSeat < 0 || toSeat > 3) {
      throw new Error('bad gift target');
    }
    const target = this.seats[toSeat];
    if (!target || target.isBot) throw new Error('gift target must be human');
    if (toSeat === fromSeat) throw new Error('cannot gift yourself');
    if (!isGiftId(giftId)) throw new Error('unknown gift');
    const gift = giftById(giftId);
    // Rate limit first: a rejected attempt must never take coins.
    const now = Date.now();
    if (now - this.giftLastAt[fromSeat] < GIFT_RATE_MS) {
      throw new Error('gift rate limited');
    }
    if (gift.price > 0) {
      if (!this.accounts || !from.playerId) throw new Error('gift needs account');
      this.accounts.charge(from.playerId, gift.price); // throws 'not enough coins' when short
    }
    this.giftLastAt[fromSeat] = now;
    for (const viewer of this.seats) {
      if (viewer.isBot || !viewer.connected || !viewer.send) continue;
      if (viewer.blocked.has(fromSeat)) continue;
      try {
        viewer.send({ type: 'gift', from: fromSeat, to: toSeat, giftId, emoji: gift.emoji, price: gift.price });
      } catch {
        // ignore
      }
    }
    return gift;
  }

  // Report a player: logged to the server console and the room's
  // moderation log (Myket UGC rule). The reporter gets an ack.
  reportPlayer(fromSeat, targetSeat, reason) {
    const from = this.seats[fromSeat];
    if (!from || from.isBot || !from.connected) throw new Error('not at table');
    if (!Number.isInteger(targetSeat) || targetSeat < 0 || targetSeat > 3) {
      throw new Error('bad report target');
    }
    const target = this.seats[targetSeat];
    if (!target || target.isBot) throw new Error('report target must be human');
    if (targetSeat === fromSeat) throw new Error('cannot report yourself');
    const cleanReason = String(reason ?? '').trim().slice(0, 200);
    const entry = {
      type: 'report',
      from: fromSeat,
      fromName: from.name,
      target: targetSeat,
      targetName: target.name,
      reason: cleanReason,
      at: Date.now(),
    };
    this.moderationLog.push(entry);
    console.log(
      `[moderation] room ${this.id} (${GAME_FA[this.game]}): ${entry.fromName} reported ${entry.targetName}: ${cleanReason || '(no reason)'}`,
    );
    try {
      from.send({ type: 'reportResult', ok: true, target: targetSeat });
    } catch {
      // ignore
    }
    return entry;
  }

  // Block: this viewer stops receiving the target's chat, gifts and
  // voice. Unblock reverses it. Both are per-viewer, per-table.
  blockPlayer(seatIndex, targetSeat) {
    const seat = this.seats[seatIndex];
    if (!seat || seat.isBot || !seat.connected) throw new Error('not at table');
    if (!Number.isInteger(targetSeat) || targetSeat < 0 || targetSeat > 3) {
      throw new Error('bad block target');
    }
    const target = this.seats[targetSeat];
    if (!target || target.isBot) throw new Error('block target must be human');
    if (targetSeat === seatIndex) throw new Error('cannot block yourself');
    seat.blocked.add(targetSeat);
    try {
      seat.send({ type: 'blockResult', target: targetSeat, blocked: true });
    } catch {
      // ignore
    }
  }

  unblockPlayer(seatIndex, targetSeat) {
    const seat = this.seats[seatIndex];
    if (!seat || seat.isBot || !seat.connected) throw new Error('not at table');
    seat.blocked.delete(targetSeat);
    try {
      seat.send({ type: 'blockResult', target: targetSeat, blocked: false });
    } catch {
      // ignore
    }
  }

  // Host mute: only the room host can mute a seat for the whole table.
  // A muted seat cannot chat, send gifts, or send voice signalling.
  hostMute(hostSeatIndex, targetSeat, muted) {
    if (hostSeatIndex !== this.hostSeat) throw new Error('only the host can mute');
    if (!Number.isInteger(targetSeat) || targetSeat < 0 || targetSeat > 3) {
      throw new Error('bad mute target');
    }
    const target = this.seats[targetSeat];
    if (!target || target.isBot) throw new Error('mute target must be human');
    if (targetSeat === hostSeatIndex) throw new Error('cannot mute yourself');
    if (muted) this.mutedSeats.add(targetSeat);
    else this.mutedSeats.delete(targetSeat);
    this.moderationLog.push({
      type: muted ? 'mute' : 'unmute',
      from: hostSeatIndex,
      target: targetSeat,
      at: Date.now(),
    });
    console.log(
      `[moderation] room ${this.id}: host ${muted ? 'muted' : 'unmuted'} ${target.name}`,
    );
    for (const viewer of this.seats) {
      if (viewer.isBot || !viewer.connected || !viewer.send) continue;
      try {
        viewer.send({
          type: 'moderation',
          action: muted ? 'muted' : 'unmuted',
          seat: targetSeat,
          name: target.name,
        });
      } catch {
        // ignore
      }
    }
  }

  // Relay one WebRTC signalling message inside this room only. The
  // server never looks at the SDP/ICE content — it only checks that
  // both ends are human seats at this table, that neither blocked the
  // other, and that the sender is not host-muted. Nothing ever leaves
  // this room, so signalling can never leak to another table.
  relayVoice(fromSeat, toSeat, payload) {
    const from = this.seats[fromSeat];
    if (!from || from.isBot || !from.connected) throw new Error('not at table');
    if (this.mode === 'silent') throw new Error('silent table');
    if (this.mutedSeats.has(fromSeat)) throw new Error('voice muted');
    if (!Number.isInteger(toSeat) || toSeat < 0 || toSeat > 3) {
      throw new Error('bad voice target');
    }
    const target = this.seats[toSeat];
    if (!target || target.isBot || !target.connected || !target.send) {
      throw new Error('voice target unavailable');
    }
    if (toSeat === fromSeat) throw new Error('cannot voice yourself');
    if (from.blocked.has(toSeat) || target.blocked.has(fromSeat)) {
      throw new Error('voice blocked');
    }
    if (!payload || typeof payload !== 'object') throw new Error('bad voice payload');
    if (!['offer', 'answer', 'candidate'].includes(payload.kind)) {
      throw new Error('bad voice payload');
    }
    if (JSON.stringify(payload).length > VOICE_PAYLOAD_MAX_LEN) {
      throw new Error('voice payload too large');
    }
    target.send({ type: 'voice', from: fromSeat, kind: payload.kind, data: payload.data ?? null });
  }

  // -- game flow -------------------------------------------------------------
  start() {
    if (this.status !== 'waiting') throw new Error('this table already started');
    if (this.humanCount() === 0) throw new Error('no human at this table yet');
    this.engine = this.game === 'shelem'
      ? new ShelemGame({ rng: shuffleRandom })
      : new HokmGame({ rng: shuffleRandom });
    this.status = 'playing';
    if (this.game === 'shelem') this.engine.startHand();
    else this.engine.startRound();
    this.lastTrick = null;
    this.nextHandAt = null;
    this.#drive();
  }

  rematch() {
    if (this.status !== 'finished') throw new Error('the match is not over yet');
    if (this.entryFee > 0) throw new Error('paid rematch needs a new table');
    if (this.onMatchEnd && !this.settled) throw new Error('match settlement pending');
    this.settled = false;
    this.status = 'waiting';
    this.start();
  }

  // One validated move from the human in `seatIndex`. Throws on anything
  // illegal; the caller turns the error into an 'error' message.
  handleAction(seatIndex, action) {
    if (!this.engine) throw new Error('the game has not started yet');
    if (this.status !== 'playing') throw new Error('the game is not in progress');
    const seat = this.seats[seatIndex];
    if (!seat || seat.isBot) throw new Error('this seat is played by a bot');
    const g = this.engine;
    // An action that belongs to the other game is rejected cleanly
    // (e.g. a trump pick in Shelem) instead of crashing on a missing
    // engine method.
    const allowed = this.game === 'shelem'
      ? new Set(['bid', 'discard', 'play'])
      : new Set(['trump', 'play']);
    if (!allowed.has(action.type)) {
      if (action.type === 'bid') throw new Error('not in bidding phase');
      if (action.type === 'discard') throw new Error('not in discard phase');
      if (action.type === 'trump') throw new Error('not in trump pick phase');
      throw new Error(`unknown action ${action.type}`);
    }
    switch (action.type) {
      case 'bid': {
        if (typeof action.amount !== 'number' && action.amount !== null) {
          throw new Error('bad bid');
        }
        g.bid(seatIndex, action.amount);
        break;
      }
      case 'discard': {
        if (!Array.isArray(action.cards) || action.cards.length !== 4) {
          throw new Error('discard must be exactly 4 cards');
        }
        g.discard(seatIndex, action.cards);
        break;
      }
      case 'play': {
        if (!action.card || typeof action.card.rank !== 'number' || typeof action.card.suit !== 'string') {
          throw new Error('bad card');
        }
        const card = { rank: action.card.rank, suit: action.card.suit };
        const completes = g.currentTrick.length === 3;
        const plays = completes ? [...g.currentTrick, { player: seatIndex, card }] : null;
        g.playCard(seatIndex, card);
        if (completes) this.#recordTrick(plays);
        break;
      }
      case 'trump': {
        if (!['S', 'H', 'D', 'C'].includes(action.suit)) throw new Error('bad trump suit');
        g.chooseTrump(seatIndex, action.suit);
        break;
      }
      default:
        throw new Error(`unknown action ${action.type}`);
    }
    this.#afterMove();
  }

  // After any move: clear the turn timer, broadcast, and drive on.
  #afterMove() {
    this.#clearTimer('turn');
    this.#clearTimer('bot');
    this.#clearTimer('botRetry');
    this.#drive();
  }

  // -- driver: who acts next? -------------------------------------------------
  #drive() {
    if (this.destroyed) return;
    if (!this.engine || this.status !== 'playing') {
      this.broadcast();
      return;
    }
    const g = this.engine;

    // The kitty is not a decision: the bidder takes it at once.
    if (g.phase === 'kitty') {
      this.#clearTimer('turn');
      try {
        g.takeKitty(g.bidder);
      } catch {
        return; // another drive already took it
      }
      this.#drive();
      return;
    }

    if (g.phase === 'redeal') {
      this.#clearTimer('turn');
      this.#later('redeal', this.opts.redealDelayMs, () => {
        if (this.status !== 'playing') return;
        g.startHand();
        this.lastTrick = null;
        this.#drive();
      });
      this.broadcast();
      return;
    }

    if (g.phase === 'handDone' || g.phase === 'roundDone') {
      this.#clearTimer('turn');
      this.nextHandAt ??= Date.now() + this.opts.nextHandDelayMs;
      this.#later('nextHand', this.opts.nextHandDelayMs, () => {
        if (this.status !== 'playing') return;
        this.nextHandAt = null;
        this.lastTrick = null;
        if (this.game === 'shelem') g.startHand();
        else g.startRound();
        this.#drive();
      });
      this.broadcast();
      return;
    }

    if (g.phase === 'matchDone') {
      this.#clearTimer('turn');
      this.status = 'finished';
      this.nextHandAt = null;
      this.#settleMatch();
      this.broadcast();
      return;
    }

    // Whose turn is it, and is that seat a bot (or a lost human)?
    const actor = this.#actingPlayer();
    if (actor === null) return;
    const seat = this.seats[actor];
    const needsBot = seat.isBot || !seat.connected;
    if (needsBot) {
      this.#clearTimer('turn');
      const delay = seat.isBot
        ? (this.opts.botDelayMs ?? botDelayMs())
        : this.opts.disconnectedBotDelayMs;
      this.#later('bot', delay, () => this.#botAct(actor));
      this.broadcast();
      return;
    }
    // A connected human's turn: arm the timer (auto-play on timeout).
    // Clear any timer armed by an earlier drive first, so joining or
    // rejoining mid-turn cannot stack timers.
    this.#clearTimer('bot');
    this.#clearTimer('botRetry');
    if (this.turnDeadline === null) {
      this.turnDeadline = Date.now() + this.opts.turnMs;
      this.#later('turn', this.opts.turnMs, () => {
        if (this.destroyed || !this.engine || this.status !== 'playing') return;
        if (this.#actingPlayer() !== actor) return;
        const s = this.seats[actor];
        if (s.isBot || !s.connected) return;
        this.lastNotice = `وقت ${s.name} تمام شد؛ بات به‌جای او بازی کرد.`;
        this.#botAct(actor);
      });
    }
    this.broadcast();
  }

  #settleMatch() {
    if (this.settled || !this.onMatchEnd) return;
    try {
      this.onMatchEnd(this);
      this.settled = true;
    } catch (error) {
      console.error('Match settlement will retry:', error.message);
      this.#later('settle', 3000, () => this.#settleMatch());
    }
  }

  // The player who must act now, or null when nobody must.
  #actingPlayer() {
    const g = this.engine;
    if (this.game === 'shelem') {
      if (g.phase === 'bidding') return g.currentBidder();
      if (g.phase === 'discard') return g.bidder;
      if (g.phase === 'playing') return g.currentPlayer();
      return null;
    }
    // Hokm.
    if (g.phase === 'trumpPick') return g.ruler;
    if (g.phase === 'playing') return g.currentPlayer();
    return null;
  }

  // Perform one bot move for `player` (a bot seat, a lost human, or a
  // human whose turn timed out). Never throws out of the room: a failed
  // bot move is retried on the next drive.
  #botAct(player) {
    if (this.destroyed || !this.engine || this.status !== 'playing') return;
    if (this.#actingPlayer() !== player) return;
    const g = this.engine;
    try {
      if (this.game === 'shelem') {
        const move = botMove(g, player, this.botLevel);
        if (move.type === 'bid') g.bid(player, move.amount);
        else if (move.type === 'discard') g.discard(player, move.cards);
        else if (move.type === 'play') {
          const completes = g.currentTrick.length === 3;
          const plays = completes ? [...g.currentTrick, { player, card: move.card }] : null;
          g.playCard(player, move.card);
          if (completes) this.#recordTrick(plays);
        } else return;
      } else {
        // Hokm: the easy level picks at random among the legal options;
        // normal and hard use the heuristics from hokmBot.
        const move = hokmBotMove(g, player, this.botLevel);
        if (move.type === 'trump') g.chooseTrump(player, move.suit);
        else if (move.type === 'play') {
          const completes = g.currentTrick.length === 3;
          const plays = completes ? [...g.currentTrick, { player, card: move.card }] : null;
          g.playCard(player, move.card);
          if (completes) this.#recordTrick(plays);
        } else return;
      }
    } catch {
      // A bot move failed (should not happen — bots only pick legal
      // moves). Retry shortly instead of stalling the table.
      this.#later('botRetry', 1000, () => this.#botAct(player));
      return;
    }
    this.#afterMove();
  }

  // Remember a completed trick for the collect animation. The engine has
  // already cleared currentTrick; the winner is read from the new state.
  #recordTrick(plays) {
    const g = this.engine;
    const last = g.tricks[g.tricks.length - 1];
    this.lastTrick = last ? { plays, winner: last.winner } : null;
  }

  // -- state broadcast (censored per seat) ------------------------------------
  broadcast() {
    if (this.destroyed) return;
    const notice = this.lastNotice;
    this.lastNotice = null;
    for (const seat of this.seats) {
      if (seat.isBot || !seat.connected || !seat.send) continue;
      try {
        seat.send({ type: 'state', ...this.#censoredState(seat.seat, notice) });
      } catch {
        // A broken socket is detached by the server layer on close.
      }
    }
    // lastTrick is a one-shot event for the collect animation: it rides
    // on exactly one broadcast, then clears so later states are clean.
    this.lastTrick = null;
  }

  sendStateTo(seatIndex) {
    const seat = this.seats[seatIndex];
    if (!seat || seat.isBot || !seat.connected || !seat.send) return;
    try {
      seat.send({ type: 'state', ...this.#censoredState(seatIndex, null) });
    } catch {
      // ignore
    }
  }

  #censoredState(forSeat, notice) {
    const g = this.engine;
    const snap = g ? g.snapshot() : null;
    // Coins + level per seat: humans with an account show their real
    // wallet and level; bots (and guests without an account) show their
    // display-only stake — the entry fee — at level 1.
    const players = this.seats.map((s) => {
      let coins = this.entryFee;
      let level = 1, avatar='avatar-classic', vip=false;
      if (this.accounts && s.playerId) {
        const p = this.accounts.get(s.playerId);
        if (p) {
          coins = p.coins;
          level = levelFor(p.xp);
          avatar=p.shop.avatar;vip=p.vipUntil>Date.now();
        }
      }
      return {
        seat: s.seat,
        // A bot always carries its strength on its name (product rule:
        // never a hidden bot, and the level is visible).
        name: s.isBot ? `${s.name} · ${LEVEL_FA[this.botLevel]}` : s.name,
        isBot: s.isBot,
        connected: s.isBot ? true : s.connected,
        voiceReady: s.voiceReady,
        isYou: s.seat === forSeat,
        coins,
        level, avatar, vip,
      };
    });
    // The viewer's own equipped cosmetics (card back + felt + avatar);
    // bots and players without an account see the defaults.
    let cosmetics = { back: 'back-classic', felt: 'felt-classic', avatar: 'avatar-classic' };
    const viewer = this.seats[forSeat];
    if (this.accounts && viewer && viewer.playerId) {
      const p = this.accounts.get(viewer.playerId);
      if (p) cosmetics = { back: p.shop.back, felt: p.shop.felt, avatar: p.shop.avatar || 'avatar-classic' };
    }
    // Pot math (same as settlement): pot = paid seats × entry fee,
    // rake = floor(pot × 10%), payout = pot − rake.
    const pot = this.seats.filter((s) => s.paidPlayerId).length * this.entryFee;
    const rake = Math.floor(pot * RAKE_RATE);
    const payout = pot - rake;
    const base = {
      roomId: this.id,
      code: this.code,
      game: this.game,
      gameFa: GAME_FA[this.game],
      isPrivate: this.isPrivate,
      mode: this.mode,
      modeFa: MODE_FA[this.mode],
      status: this.status,
      seat: forSeat,
      players,
      cosmetics,
      vipStickersUntil: this.accounts?.get(viewer?.playerId)?.stickers?.vipUntil || 0,
      entryFee: this.entryFee,
      pot,
      rake,
      payout,
      gifts: giftCatalog(),
      hostSeat: this.hostSeat,
      mutedSeats: [...this.mutedSeats],
      blockedSeats: viewer ? [...viewer.blocked] : [],
      phase: snap ? snap.phase : 'waiting',
      handCounts: snap ? snap.hands.map((h) => h.length) : [0, 0, 0, 0],
      hand: snap ? [...snap.hands[forSeat]] : [],
      currentTrick: snap ? snap.currentTrick : [],
      lastTrick: this.lastTrick,
      trickLeader: snap ? snap.trickLeader : null,
      tricksWon: snap ? snap.tricksWon : [0, 0, 0, 0],
      trump: snap ? snap.trump : null,
      currentPlayer: this.engine ? this.#actingPlayer() : null,
      turnDeadline: this.turnDeadline,
      turnDuration: this.opts.turnMs,
      serverTime: Date.now(),
      nextHandAt: this.nextHandAt,
      notice: notice || null,
      legalBid: [],
      legalCards: [],
      canDiscard: false,
      canPickTrump: false,
    };
    if (!snap) {
      base.statusText = 'در انتظار بازیکنان…';
      return base;
    }
    if (this.game === 'shelem') {
      Object.assign(base, {
        handNumber: snap.handNumber,
        dealer: snap.dealer,
        currentBid: snap.currentBid,
        highestBidder: snap.highestBidder,
        bidTurn: snap.bidTurn,
        passed: snap.passed,
        bidder: snap.bidder,
        bid: snap.bid,
        kittySize: snap.kittySize,
        matchScores: snap.matchScores,
        handPoints: snap.handPoints,
        handResult: snap.handResult,
        matchWinnerTeam: snap.matchWinnerTeam,
      });
      if (snap.phase === 'bidding' && snap.bidTurn === forSeat) {
        base.legalBid = this.engine.legalBidAmounts(forSeat);
      }
      if (snap.phase === 'discard' && snap.bidder === forSeat) {
        base.canDiscard = true;
      }
    } else {
      Object.assign(base, {
        roundNumber: snap.roundNumber,
        ruler: snap.ruler,
        teamTricks: snap.teamTricks,
        matchPoints: snap.matchPoints,
        roundResult: snap.roundResult,
        matchWinnerTeam: snap.matchWinnerTeam,
      });
      if (snap.phase === 'trumpPick' && snap.ruler === forSeat) {
        base.canPickTrump = true;
      }
    }
    if (snap.phase === 'playing' && this.engine.currentPlayer() === forSeat) {
      base.legalCards = this.engine.legalPlaysFor(forSeat);
    }
    base.statusText = this.#statusText(forSeat, snap);
    return base;
  }

  #statusText(forSeat, snap) {
    const name = (p) => (p === forSeat ? 'شما' : this.seats[p].name);
    if (this.status === 'finished') {
      const winner = snap.matchWinnerTeam;
      return winner === null
        ? 'مسابقه تمام شد.'
        : teamOf(forSeat) === winner
          ? 'مسابقه تمام شد — تیم شما برنده شد!'
          : 'مسابقه تمام شد — تیم حریف برنده شد.';
    }
    if (this.game === 'shelem') {
      switch (snap.phase) {
        case 'bidding': {
          const bidder = snap.bidTurn;
          const bidText = snap.currentBid === null ? 'هنوز پیشنهادی نیست' : `بالاترین پیشنهاد: ${snap.currentBid}`;
          return bidder === forSeat
            ? `نوبت پیشنهاد شماست — ${bidText}.`
            : `نوبت پیشنهاد ${name(bidder)} است — ${bidText}.`;
        }
        case 'kitty':
          return `${name(snap.bidder)} زمین را می‌گیرد…`;
        case 'discard':
          return snap.bidder === forSeat
            ? 'شما زمین را گرفتید؛ ۴ ورق برای زمین انتخاب کنید.'
            : `${name(snap.bidder)} دارد ۴ ورق برای زمین انتخاب می‌کند…`;
        case 'playing': {
          const p = this.engine.currentPlayer();
          const trumpText = snap.trump ? ` حکم: ${snap.trump}` : ' اولین ورق حکم را مشخص می‌کند';
          return p === forSeat ? `نوبت شماست.${trumpText}.` : `نوبت ${name(p)} است.${trumpText}.`;
        }
        case 'redeal':
          return 'همه پاس دادند؛ ورق‌ها دوباره پخش می‌شوند…';
        case 'handDone':
          return 'دست تمام شد — دست بعد به‌زودی شروع می‌شود…';
        default:
          return '';
      }
    }
    // Hokm.
    switch (snap.phase) {
      case 'trumpPick':
        return snap.ruler === forSeat
          ? 'شما حاکم هستید — حکم را انتخاب کنید.'
          : `${name(snap.ruler)} حاکم است و دارد حکم را انتخاب می‌کند…`;
      case 'playing': {
        const p = this.engine.currentPlayer();
        return p === forSeat ? 'نوبت شماست.' : `نوبت ${name(p)} است.`;
      }
      case 'roundDone':
        return 'دست تمام شد — دست بعد به‌زودی شروع می‌شود…';
      default:
        return '';
    }
  }

  // -- timers ------------------------------------------------------------------
  #later(kind, ms, fn) {
    if ([...this.timers].some((entry) => entry.kind === kind)) return;
    const entry = { kind, timer: null };
    entry.timer = setTimeout(() => {
      this.timers.delete(entry);
      if (!this.destroyed) fn();
    }, ms);
    this.timers.add(entry);
    return entry;
  }

  #clearTimer(kind) {
    for (const entry of [...this.timers]) {
      if (entry.kind === kind) {
        clearTimeout(entry.timer);
        this.timers.delete(entry);
      }
    }
    if (kind === 'turn') this.turnDeadline = null;
  }

  destroy() {
    this.destroyed = true;
    for (const entry of [...this.timers]) clearTimeout(entry.timer);
    this.timers.clear();
    // A room removed before the match starts refunds every paid seat.
    if (this.status === 'waiting' && this.accounts) {
      for (const seat of this.seats) {
        if (seat.paidPlayerId) {
          try {
            this.accounts.credit(seat.paidPlayerId, this.entryFee);
            seat.paidPlayerId = null;
          } catch {
            // ignore
          }
        }
      }
    }
    for (const seat of this.seats) seat.send = null;
  }

  // Public view for the lobby list (no codes of private rooms, no tokens).
  publicInfo() {
    return {
      id: this.id,
      game: this.game,
      gameFa: GAME_FA[this.game],
      isPrivate: this.isPrivate,
      mode: this.mode,
      modeFa: MODE_FA[this.mode],
      entryFee: this.entryFee,
      status: this.status,
      humanCount: this.humanCount(),
      players: this.seats.filter((s) => !s.isBot).map((s) => s.name),
      openSeats: this.openSeats(),
    };
  }
}

export { randomCode };
