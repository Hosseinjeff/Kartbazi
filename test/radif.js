// Fast deterministic audio-clock test. Run with node test/radif.js.
import assert from 'node:assert/strict';
import { tunes, playRadif } from '../public/radif.js';

assert.equal(tunes.length, 5);
assert.equal(new Set(tunes.map(t => t.name)).size, 5);
for (const tune of tunes) {
  for (const bar of [...tune.theme, ...tune.response]) {
    const beats = bar.split(' ').slice(1).map(n => Number(n.split(':')[1] || 2));
    assert.equal(beats.reduce((a, b) => a + b), 12, tune.name + ' ' + bar);
  }
}

const buffers = [], events = [], running = new Set();
const connection = () => ({
  connect(next) { this.next = next; },
  disconnect() { this.next = null; },
});
const context = {
  state: 'running', currentTime: 0,
  createBuffer(channels, length, rate) {
    assert.equal(channels, 1);
    const data = new Float32Array(length);
    const buffer = { data, rate, getChannelData: () => data };
    buffers.push(buffer);
    return buffer;
  },
  createGain() {
    return { ...connection(), gain: {
      setValueAtTime(value) { this.value = value; },
      linearRampToValueAtTime(end) { this.end = end; },
    } };
  },
  createBufferSource() {
    return { ...connection(), playbackRate: {},
      start(at) {
        assert.ok(at >= context.currentTime && at <= context.currentTime + .25);
        this.at = at;
        this.value = this.next.gain.value;
        running.add(this);
        events.push(this);
      },
      stop(at) { this.end = at; },
    };
  },
};
function tick(time) {
  context.currentTime = time;
  for (const source of running) {
    if (source.end <= time) {
      source.onended();
      running.delete(source);
    }
  }
  poll?.();
}

let poll;
const { setInterval, clearInterval } = globalThis;
globalThis.setInterval = (handler, ms) => {
  assert.equal(ms, 75);
  assert.equal(poll, undefined);
  return poll = handler;
};
globalThis.clearInterval = id => {
  assert.equal(id, poll);
  poll = undefined;
};
try {
  for (const [index, tune] of tunes.entries()) {
    events.length = 0;
    const period = 24 * 12 * 10 / tune.bpm;
    const base = context.currentTime;
    const stop = playRadif(context, {}, index);
    assert.equal(buffers.length, 5, 'Reuse one set of instruments per context');
    for (let t = .075; t < period * 2; t += .075) {
      tick(base + t);
      assert.ok(running.size < 16, 'Bounded active voices');
    }
    const start = events[0].at;
    const sequence = n => events.filter(s => s.at >= start + n * period - 1e-5 &&
        s.at < start + (n + 1) * period - 1e-5)
      .map(s => [Math.round((s.at - start - n * period) * 1e5 + 1e-5),
        buffers.indexOf(s.buffer), s.playbackRate.value, s.value]);
    assert.ok(sequence(0).length > 100);
    assert.deepEqual(sequence(1), sequence(0), 'Seamless loop at the exact audio-clock boundary');
    const before = events.length;
    tick(base + 50 * period);
    assert.ok(events.length - before < 9, 'No late burst after suspension');
    stop();
    stop();
    assert.equal(poll, undefined);
    tick(context.currentTime + .05);
    assert.equal(running.size, 0, 'No lingering voices after stop');
  }
  assert.ok(buffers.reduce((n, b) => n + b.data.byteLength, 0) < 512 * 1024);
  for (const { data } of buffers) {
    assert.ok(data.every(v => Math.abs(v) <= 1));
    assert.ok(data.some(v => Math.abs(v) > .85));
    assert.ok(!data[0] && !data.at(-1));
  }
} finally {
  Object.assign(globalThis, { setInterval, clearInterval });
}
console.log('All five radif arrangements loop and stop cleanly.');
