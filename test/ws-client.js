// Test WebSocket client helper (Node built-in WebSocket).
// Queues every received message; waitFor() resolves on the first queued
// or future message matching a predicate.

export class TestClient {
  constructor(url) {
    this.ws = new WebSocket(url);
    this.messages = [];
    this.waiters = [];
    this.ws.addEventListener('message', (ev) => {
      let msg;
      try {
        msg = JSON.parse(ev.data);
      } catch {
        return;
      }
      this.messages.push(msg);
      for (const w of [...this.waiters]) {
        if (w.pred(msg)) {
          this.waiters.splice(this.waiters.indexOf(w), 1);
          w.resolve(msg);
        }
      }
    });
    this.ws.addEventListener('error', () => {});
  }

  open() {
    if (this.ws.readyState === WebSocket.OPEN) return Promise.resolve();
    return new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true });
      this.ws.addEventListener('error', reject, { once: true });
    });
  }

  send(obj) {
    this.ws.send(JSON.stringify(obj));
  }

  waitFor(pred, timeoutMs, label) {
    const found = this.messages.find(pred);
    if (found) return Promise.resolve(found);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const i = this.waiters.indexOf(entry);
        if (i >= 0) this.waiters.splice(i, 1);
        reject(new Error(`timeout waiting for: ${label}`));
      }, timeoutMs);
      const entry = {
        pred,
        resolve: (msg) => {
          clearTimeout(timer);
          resolve(msg);
        },
      };
      this.waiters.push(entry);
    });
  }

  waitForState(pred, timeoutMs, label) {
    return this.waitFor(
      (m) => m.type === 'state' && (!pred || pred(m)),
      timeoutMs,
      label,
    );
  }

  lastState() {
    for (let i = this.messages.length - 1; i >= 0; i--) {
      if (this.messages[i].type === 'state') return this.messages[i];
    }
    return null;
  }

  errors() {
    return this.messages.filter((m) => m.type === 'error');
  }

  close() {
    try {
      this.ws.close();
    } catch {
      // ignore
    }
  }
}

// Auto-player for the end-to-end tests: answers every state with a legal
// move for `seat` (pass in bidding, first 4 cards in discard, first
// legal card in play, spades for trump). One action per state: the flag
// clears on the next state, and the server only advances the turn on a
// valid action, so a stale state can never produce a double move.
export function attachAutoPlayer(client, seat) {
  client.ws.addEventListener('message', (ev) => {
    let msg;
    try {
      msg = JSON.parse(ev.data);
    } catch {
      return;
    }
    if (msg.type !== 'state') return;
    if (msg.seat !== seat || msg.status !== 'playing') return;
    let action = null;
    if (msg.phase === 'bidding' && msg.bidTurn === seat) {
      action = { type: 'bid', amount: null };
    } else if (msg.phase === 'discard' && msg.canDiscard) {
      action = { type: 'discard', cards: msg.hand.slice(0, 4) };
    } else if (msg.phase === 'playing' && msg.currentPlayer === seat && msg.legalCards.length > 0) {
      action = { type: 'play', card: msg.legalCards[0] };
    } else if (msg.phase === 'trumpPick' && msg.canPickTrump) {
      action = { type: 'trump', suit: 'S' };
    }
    if (!action) return;
    client.send({ type: 'action', action });
  });
}
