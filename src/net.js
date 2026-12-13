// WebSocket message protocol — one client connection.
// The server layer only: parses JSON messages, maps each connection to
// a room seat, and forwards validated actions to the Room. All game
// rules live in the engine + Room; this file never touches a deck.
//
// Client -> server:
//   { type: 'identify', playerId, name } — register the guest account
//   { type: 'create', game: 'shelem'|'hokm', private: bool, entryFee, mode: 'silent'|'voice', botLevel: 'easy'|'normal'|'hard', name }
//   { type: 'join', roomId, name }
//   { type: 'joinCode', code, name }
//   { type: 'rejoin', roomId, token }
//   { type: 'start' }            — start the table (fills bots)
//   { type: 'rematch' }          — new match after matchDone
//   { type: 'action', action }   — { type:'bid'|'discard'|'play'|'trump', ... }
//   { type: 'leave' }
//   { type: 'daily' }            — claim the daily login reward
//   { type: 'shopBuy', itemId }  — buy a cosmetic item with coins
//   { type: 'shopEquip', itemId } — equip an owned cosmetic item
//   { type: 'adWatch' }          — claim the rewarded-ad grant (the
//                                  client shows the placeholder first)
//   { type: 'chat', text }       — table-only chat (filtered, rate-limited; silent tables reject it)
//   { type: 'gift', to, giftId } — cosmetic gift to a seat (priced gifts charge the sender's coins)
//   { type: 'report', target, reason } — report a player (moderation log)
//   { type: 'block' | 'unblock', target } — stop receiving a player's chat/gifts/voice
//   { type: 'hostMute', target, muted } — host mutes a seat for the table
//   { type: 'voice', to, payload } — WebRTC signalling relay (same room only)
// Server -> client:
//   { type: 'joined', roomId, code, seat, token }
//   { type: 'state', ... }       — censored room state (see room.js)
//   { type: 'profile', profile, coinsNotice? } — account snapshot
//   { type: 'dailyResult', ... } / { type: 'shopResult', ... } /
//   { type: 'adResult', ... }    — account action results
//   { type: 'chat', seat, name, text, time } / { type: 'chatHistory', messages }
//   { type: 'gift', from, to, giftId, emoji }
//   { type: 'reportResult', ok, target } / { type: 'blockResult', target, blocked }
//   { type: 'moderation', action: 'muted'|'unmuted', seat, name }
//   { type: 'voice', from, kind, data } — relayed signalling (same room only)
//   { type: 'error', message }   — rejected request / illegal move
//   { type: 'left' }

import { Lobby } from './lobby.js';
import { newPlayerId, validPlayerId } from './accounts.js';

// A few common engine errors, in Persian, for the status line. Anything
// unmapped is sent through as-is (the engines throw English messages).
const ERROR_FA = {
  'not in bidding phase': 'الان نوبت پیشنهاد نیست.',
  "not this player's turn to bid": 'نوبت پیشنهاد شما نیست.',
  'not in playing phase': 'الان نمی‌شود ورق بازی کرد.',
  "not player 0's turn to play": 'نوبت بازی شما نیست.',
  "not player 1's turn to play": 'نوبت بازی شما نیست.',
  "not player 2's turn to play": 'نوبت بازی شما نیست.',
  "not player 3's turn to play": 'نوبت بازی شما نیست.',
  'not in kitty phase': 'الان نوبت گرفتن زمین نیست.',
  'only the bidder takes the kitty': 'فقط پیشنهاددهنده زمین را می‌گیرد.',
  'not in discard phase': 'الان نوبت دور ریختن نیست.',
  'only the bidder discards': 'فقط پیشنهاددهنده دور می‌ریزد.',
  'discard must be exactly 4 cards': 'دور ریختن باید دقیقاً ۴ ورق باشد.',
  'not in trump pick phase': 'الان نوبت انتخاب حکم نیست.',
  'only the ruler picks the trump': 'فقط حاکم حکم را انتخاب می‌کند.',
  'this table is full': 'این میز پر است.',
  'this table already started': 'این میز شروع شده است.',
  'only the host can start the match': 'فقط میزبان می‌تواند بازی را شروع کند.',
  'paid rematch needs a new table': 'برای مسابقهٔ بعد با ورودی، میز جدیدی بسازید.',
  'match settlement pending': 'ثبت نتیجه در جریان است. کمی بعد دوباره امتحان کنید.',
  'account already at this table': 'این حساب از قبل سر میز صندلی دارد.',
  'room not found': 'این میز یا صندلی دیگر در دسترس نیست.',
  'the game has not started yet': 'بازی هنوز شروع نشده است.',
  'the game is not in progress': 'بازی در جریان نیست.',
  'the match is not over yet': 'مسابقه هنوز تمام نشده است.',
  'this table is finished': 'این میز تمام شده است.',
  'no human at this table yet': 'هنوز کسی سر این میز نیست.',
  'this seat is played by a bot': 'این صندلی را بات بازی می‌کند.',
  'unknown action undefined': 'دستور ناشناخته.',
};

function faError(err) {
  const msg = err && err.message ? err.message : String(err);
  if (ERROR_FA[msg]) return ERROR_FA[msg];
  if (msg.startsWith('illegal play')) return 'این ورق را نمی‌توانید بازی کنید.';
  if (msg.startsWith('illegal bid')) return 'این پیشنهاد ممکن نیست.';
  if (msg.startsWith('illegal discard')) return 'دور ریختن ممکن نیست.';
  if (msg.startsWith('not player')) return 'نوبت بازی شما نیست.';
  if (msg.startsWith('unknown action')) return 'دستور ناشناخته.';
  return msg;
}

export function createLobby({ roomOpts = {}, accounts = null } = {}) {
  return new Lobby({ roomOpts, accounts });
}

// Wire one WsConnection to the lobby. Returns a handle with close().
// `accounts` is optional: without it the tables work exactly as before
// (free guest tables, no wallet).
export function handleConnection(lobby, conn, accounts = null) {
  const state = {
    room: null, // Room
    seat: null, // number
    token: null,
    name: 'بازیکن',
    playerId: null,
    closed: false,
  };

  const send = (msg) => {
    if (!state.closed) conn.send(JSON.stringify(msg));
  };
  const seatSend = (msg) => send(msg);
  const ownsSeat = () => state.room?.seats[state.seat]?.send === seatSend;

  const sendProfile = (coinsNotice = null) => {
    if (!accounts || !state.playerId) return;
    const profile = accounts.publicProfile(state.playerId);
    if (profile) send({ type: 'profile', profile, coinsNotice });
  };

  // Identify (or re-identify) the guest account for this connection.
  // An invalid id gets a fresh one from the server; the client stores
  // the id from the profile message.
  const identify = (playerId, name) => {
    if (!accounts) return null;
    const id = validPlayerId(playerId) ? playerId : newPlayerId();
    const player = accounts.getOrCreate(id, name);
    state.playerId = player.id;
    accounts.presence?.add(state);
    state.name = player.name;
    return player;
  };

  const joinRoom = (room, name) => {
    const { seat, token } = room.addHuman(name, seatSend, state.playerId);
    state.room = room;
    state.seat = seat;
    state.token = token;
    state.name = name;
    send({ type: 'joined', roomId: room.id, code: room.code, game: room.game, seat, token });
    sendProfile();
    room.sendStateTo(seat);
    room.sendChatHistory(seat);
  };

  const detach = () => {
    if (ownsSeat()) {
      state.room.detach(state.seat);
    }
    state.room = null;
    state.seat = null;
    state.token = null;
  };

  conn.on('message', (text) => {
    let msg;
    try {
      msg = JSON.parse(text);
    } catch {
      send({ type: 'error', message: 'پیام نامعتبر.' });
      return;
    }
    if (!msg || typeof msg.type !== 'string') {
      send({ type: 'error', message: 'پیام نامعتبر.' });
      return;
    }
    if (state.room && !ownsSeat()) {
      send({ type: 'sessionReplaced' });
      conn.close();
      return;
    }
    try {
      switch (msg.type) {
        case 'identify': {
          if (!accounts) {
            send({ type: 'error', message: 'حساب کاربری در این سرور فعال نیست.' });
            break;
          }
          identify(msg.playerId, String(msg.name || 'بازیکن').slice(0, 24));
          sendProfile();
          break;
        }
        case 'club': {
          if(!accounts || !state.playerId || state.room) throw new Error('دسترسی به باشگاه ممکن نیست.');
          const data = accounts.club(state.playerId,msg);
          if(msg.op && msg.page!=='clan') sendProfile();
          send({type:'club',page:msg.page,request:msg.request,data});
          break;
        }
        case 'daily': {
          if (!accounts || !state.playerId) {
            send({ type: 'error', message: 'برای گرفتن سکهٔ روزانه اول شناسایی شوید.' });
            break;
          }
          const result = accounts.claimDaily(state.playerId);
          send({ type: 'dailyResult', ...result });
          sendProfile(result.granted ? `+${result.amount} سکهٔ روزانه گرفتی!` : null);
          break;
        }
        case 'shopBuy': {
          if (!accounts || !state.playerId) {
            send({ type: 'error', message: 'برای خرید اول شناسایی شوید.' });
            break;
          }
          let result;
          try {
            result = accounts.buyItem(state.playerId, String(msg.itemId || ''));
          } catch (err) {
            // Shop funds errors get a shop message, not the entry-fee one.
            if (err && err.message === 'not enough coins') throw new Error('shop not enough coins');
            if (err && err.message === 'not enough diamonds') throw new Error('shop not enough diamonds');
            throw err;
          }
          send({ type: 'shopResult', action: 'buy', ...result });
          sendProfile(result.bought ? 'آیتم خریده شد و پوشیده شد.' : null);
          break;
        }
        case 'shopEquip': {
          if (!accounts || !state.playerId) {
            send({ type: 'error', message: 'برای تغییر ظاهر اول شناسایی شوید.' });
            break;
          }
          const result = accounts.equipItem(state.playerId, String(msg.itemId || ''));
          send({ type: 'shopResult', action: 'equip', ...result });
          sendProfile();
          break;
        }
        case 'adWatch': {
          if (!accounts || !state.playerId) {
            send({ type: 'error', message: 'برای گرفتن سکهٔ تبلیغ اول شناسایی شوید.' });
            break;
          }
          const result = accounts.grantAd(state.playerId);
          send({ type: 'adResult', ...result });
          sendProfile(result.granted ? `+${result.coins} سکه از تبلیغ گرفتی!` : null);
          break;
        }
        case 'create': {
          if (state.room) throw new Error('you are already at a table');
          if (msg.game !== 'shelem' && msg.game !== 'hokm') {
            throw new Error('unknown game');
          }
          const room = lobby.create({
            game: msg.game,
            isPrivate: Boolean(msg.private),
            entryFee: Number(msg.entryFee) || 0,
            mode: msg.mode === 'silent' ? 'silent' : 'voice',
            botLevel: msg.botLevel,
          });
          try {
            joinRoom(room, String(msg.name || 'بازیکن').slice(0, 24));
          } catch (error) {
            lobby.remove(room.id);
            throw error;
          }
          break;
        }
        case 'join': {
          if (state.room) throw new Error('you are already at a table');
          const room = lobby.get(String(msg.roomId || ''));
          if (!room) throw new Error('room not found');
          joinRoom(room, String(msg.name || 'بازیکن').slice(0, 24));
          break;
        }
        case 'joinCode': {
          if (state.room) throw new Error('you are already at a table');
          const room = lobby.getByCode(String(msg.code || ''));
          if (!room) throw new Error('room not found');
          joinRoom(room, String(msg.name || 'بازیکن').slice(0, 24));
          break;
        }
        case 'rejoin': {
          if (state.room) throw new Error('you are already at a table');
          const room = lobby.get(String(msg.roomId || ''));
          if (!room) throw new Error('room not found');
          const found = room.rejoin(String(msg.token || ''), seatSend);
          if (!found) throw new Error('room not found');
          state.room = room;
          state.seat = found.seat;
          state.token = found.token;
          state.name = room.seats[found.seat].name;
          state.playerId = room.seats[found.seat].playerId || state.playerId;
          if (state.playerId) accounts?.presence?.add(state);
          send({ type: 'joined', roomId: room.id, code: room.code, game: room.game, seat: found.seat, token: found.token });
          sendProfile();
          room.sendStateTo(found.seat);
          room.sendChatHistory(found.seat);
          break;
        }
        case 'start': {
          if (!state.room) throw new Error('you are not at a table');
          if (state.seat !== state.room.hostSeat) throw new Error('only the host can start the match');
          state.room.start();
          break;
        }
        case 'rematch': {
          if (!state.room) throw new Error('you are not at a table');
          if (state.seat !== state.room.hostSeat) throw new Error('only the host can start the match');
          state.room.rematch();
          break;
        }
        case 'action': {
          if (!state.room || state.seat === null) throw new Error('you are not at a table');
          if (!msg.action || typeof msg.action.type !== 'string') {
            throw new Error('bad action');
          }
          state.room.handleAction(state.seat, msg.action);
          break;
        }
        case 'leave': {
          if (state.room && state.seat !== null) state.room.leave(state.seat);
          state.room = null;
          state.seat = null;
          state.token = null;
          send({ type: 'left' });
          break;
        }
        case 'chat': {
          if (!state.room || state.seat === null) throw new Error('you are not at a table');
          state.room.sendChat(state.seat, String(msg.text ?? ''));
          break;
        }
        case 'gift': {
          if (!state.room || state.seat === null) throw new Error('you are not at a table');
          try {
            state.room.sendGift(state.seat, Number(msg.to), String(msg.giftId || ''));
          } catch (err) {
            // A gift the sender cannot afford gets a gift message, not
            // the entry-fee one.
            if (err && err.message === 'not enough coins') throw new Error('gift not enough coins');
            throw err;
          }
          break;
        }
        case 'report': {
          if (!state.room || state.seat === null) throw new Error('you are not at a table');
          state.room.reportPlayer(state.seat, Number(msg.target), String(msg.reason || ''));
          break;
        }
        case 'block': {
          if (!state.room || state.seat === null) throw new Error('you are not at a table');
          state.room.blockPlayer(state.seat, Number(msg.target));
          break;
        }
        case 'unblock': {
          if (!state.room || state.seat === null) throw new Error('you are not at a table');
          state.room.unblockPlayer(state.seat, Number(msg.target));
          break;
        }
        case 'hostMute': {
          if (!state.room || state.seat === null) throw new Error('you are not at a table');
          state.room.hostMute(state.seat, Number(msg.target), Boolean(msg.muted));
          break;
        }
        case 'voiceReady': {
          if (!state.room || state.seat === null) break;
          state.room.setVoiceReady(state.seat, msg.ready === true);
          break;
        }
        case 'voice': {
          if (!state.room || state.seat === null) throw new Error('you are not at a table');
          state.room.relayVoice(state.seat, Number(msg.to), msg.payload);
          break;
        }
        default:
          throw new Error(`unknown message ${msg.type}`);
      }
    } catch (err) {
      if (err && err.message === 'room not found') {
        send({ type: 'error', message: 'میز پیدا نشد — کد یا شناسه را بررسی کنید.' });
      } else if (err && err.message === 'you are already at a table') {
        send({ type: 'error', message: 'شما الان سر یک میز هستید.' });
      } else if (err && err.message === 'you are not at a table') {
        send({ type: 'error', message: 'شما سر هیچ میزی نیستید.' });
      } else if (err && err.message === 'unknown game') {
        send({ type: 'error', message: 'بازی ناشناخته.' });
      } else if (err && err.message === 'bad action') {
        send({ type: 'error', message: 'دستور نادرست.' });
      } else if (err && err.message === 'not at table') {
        send({ type: 'error', message: 'شما سر هیچ میزی نیستید.' });
      } else if (err && err.message === 'empty chat') {
        send({ type: 'error', message: 'پیام خالی است.' });
      } else if (err && err.message === 'chat too long') {
        send({ type: 'error', message: 'پیام خیلی طولانی است (حداکثر ۲۰۰ حرف).' });
      } else if (err && err.message === 'chat rate limited') {
        send({ type: 'error', message: 'پیام‌ها را خیلی سریع می‌فرستی؛ کمی صبر کن.' });
      } else if (err && err.message === 'muted by host') {
        send({ type: 'error', message: 'میزبان شما را بی‌صدا کرده است.' });
      } else if (err && err.message === 'voice muted') {
        send({ type: 'error', message: 'میزبان صدای شما را بسته است.' });
      } else if (err && err.message === 'voice blocked') {
        send({ type: 'error', message: 'ارتباط صوتی با این بازیکن ممکن نیست.' });
      } else if (err && err.message === 'voice target unavailable') {
        send({ type: 'error', message: 'این بازیکن برای تماس صوتی در دسترس نیست.' });
      } else if (err && err.message === 'bad voice target' || err.message === 'bad voice payload' || err.message === 'voice payload too large') {
        send({ type: 'error', message: 'پیام صوتی نامعتبر است.' });
      } else if (err && err.message === 'cannot voice yourself') {
        send({ type: 'error', message: 'نمی‌توانید با خودتان تماس بگیرید.' });
      } else if (err && err.message === 'bad gift target' || err.message === 'unknown gift') {
        send({ type: 'error', message: 'این هدیه وجود ندارد.' });
      } else if (err && err.message === 'gift target must be human') {
        send({ type: 'error', message: 'هدیه فقط به بازیکن واقعی داده می‌شود.' });
      } else if (err && err.message === 'cannot gift yourself') {
        send({ type: 'error', message: 'نمی‌توانید به خودتان هدیه بدهید.' });
      } else if (err && err.message === 'gift rate limited') {
        send({ type: 'error', message: 'هدیه‌ها را خیلی سریع می‌فرستی؛ کمی صبر کن.' });
      } else if (err && err.message === 'bad report target' || err.message === 'report target must be human') {
        send({ type: 'error', message: 'این بازیکن را نمی‌شود گزارش کرد.' });
      } else if (err && err.message === 'cannot report yourself') {
        send({ type: 'error', message: 'نمی‌توانید خودتان را گزارش کنید.' });
      } else if (err && err.message === 'bad block target' || err.message === 'block target must be human') {
        send({ type: 'error', message: 'این بازیکن را نمی‌شود بلاک کرد.' });
      } else if (err && err.message === 'cannot block yourself') {
        send({ type: 'error', message: 'نمی‌توانید خودتان را بلاک کنید.' });
      } else if (err && err.message === 'only the host can mute') {
        send({ type: 'error', message: 'فقط میزبان می‌تواند بازیکنی را بی‌صدا کند.' });
      } else if (err && err.message === 'bad mute target' || err.message === 'mute target must be human') {
        send({ type: 'error', message: 'این بازیکن را نمی‌شود بی‌صدا کرد.' });
      } else if (err && err.message === 'cannot mute yourself') {
        send({ type: 'error', message: 'نمی‌توانید خودتان را بی‌صدا کنید.' });
      } else if (err && err.message === 'silent table') {
        send({ type: 'error', message: 'در میز سکوت نمی‌شود حرف زد یا چت کرد.' });
      } else if (err && err.message === 'gift needs account') {
        send({ type: 'error', message: 'هدیه‌های پولی فقط با حساب کاربری فرستاده می‌شوند.' });
      } else if (err && err.message === 'gift not enough coins') {
        send({ type: 'error', message: 'سکهٔ کافی برای این هدیه نداری.' });
      } else if (err && err.message === 'shop not enough coins') {
        send({ type: 'error', message: 'سکهٔ کافی برای خرید این آیتم نداری.' });
      } else if (err && err.message === 'shop not enough diamonds') {
        send({ type: 'error', message: 'الماس کافی برای خرید این آیتم نداری.' });
      } else if (err && err.message === 'cannot equip') {
        send({ type: 'error', message: 'این آیتم پوشیدنی نیست.' });
      } else if (err && err.message === 'not enough coins') {
        send({
          type: 'error',
          message: 'سکهٔ شما برای این میز کافی نیست. سکهٔ روزانه بگیرید یا با ربات رایگان بازی کنید.',
        });
      } else if (err && err.message === 'account required') {
        send({ type: 'error', message: 'برای میز با ورودی باید شناسایی شوید؛ صفحه را تازه کنید و دوباره تلاش کنید.' });
      } else if (err && err.message === 'unknown player') {
        send({ type: 'error', message: 'حساب شما پیدا نشد. صفحه را تازه کنید.' });
      } else if (err && err.message === 'unknown item') {
        send({ type: 'error', message: 'این آیتم در فروشگاه نیست.' });
      } else if (err && err.message === 'not owned') {
        send({ type: 'error', message: 'این آیتم را هنوز نخریده‌اید.' });
      } else {
        send({ type: 'error', message: faError(err) });
      }
    }
  });

  conn.on('close', () => {
    accounts?.presence?.delete(state);
    state.closed = true;
    clearInterval(keepalive);
    detach();
  });
  conn.on('error', () => {
    // The socket is gone; 'close' will follow and detach the seat.
  });

  // Keepalive: a ping every 30 s. A dead socket surfaces as an error
  // or a close, and the room then substitutes a bot for that seat.
  const keepalive = setInterval(() => {
    if (state.closed) {
      clearInterval(keepalive);
      return;
    }
    conn.ping();
  }, 30000);
  keepalive.unref?.();

  return {
    close() {
      state.closed = true;
      clearInterval(keepalive);
      conn.close();
    },
  };
}
