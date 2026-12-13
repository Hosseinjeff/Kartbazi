// Instrumental adaptations of the vocal themes in Twelve Persian Folk-Songs,
// collected by Blair Fairchild, Novello, 1904. Public-domain score digitized by
// Sibley Music Library, University of Rochester, https://hdl.handle.net/1802/24631
// The responses, ornamentation, accompaniment and sounds are new. No recordings.
// Each bar is in 6/8. MIDI:duration uses sixteenths, default 2. Zero is a rest.
// The initial bass pitch before each bar is the open string for its accompaniment.
export const tunes = [
  {
    name: 'مژده به بلبل دهید', bpm: 73, voice: 'santur', // VIII, pp. 29–30
    theme: [
      '43 67:3 69:1 70 70 70 70', '43 70:3 72:1 70 69 67 66',
      '43 67 67 70 69 67 66', '50 67 66 67 69 67 66',
      '43 67 66 67 69 67 66', '48 67 67 62 64 62 60',
      '50 62 62:6 0:4', '43 67:6 62:4 0',
    ],
    response: [
      '43 70:4 69 67:3 66:1 67', '48 72:6 70 69 67',
      '50 69:3 70:1 69 67:4 66', '43 67:8 62 0',
      '43 74:4 72 70 69 67', '48 72 70 69 67:4 0',
      '50 62 66 67 69:3 67:1 66', '43 67:6 0 62:4',
    ],
  },
  {
    name: 'خواهم که بر زلفت', bpm: 53, voice: 'setar', // III, pp. 14–15
    theme: [
      '43 67 69 67 67 62 62', '50 69:3 70:1 69 70 69 67',
      '43 67:6 67:6', '46 70 69 70 72 70 69',
      '48 67 69 70 72:4 72', '48 72:3 72:1 72 72:3 72:1 72',
      '48 72:3 72:1 72 72:4 75', '43 74 74 74 70 69 67',
    ],
    response: [
      '43 67:6 69 70:4', '48 72:8 70 69',
      '50 70:4 69 67:4 65', '43 67:8 0:4',
      '46 74:4 75 74:4 72', '48 70:6 69 70 72',
      '50 70 69 67 65 62:4', '43 67:8 0:4',
    ],
  },
  {
    name: 'من از گردش', bpm: 85, voice: 'setar', // IX, p. 35
    theme: [
      '41 69 69 67 67:3 65:1 67', '41 69 69 70 69:6',
      '46 70:3 69:1 67 69:3 67:1 65', '48 67:6 67:4 0',
      '41 69 69 67 67:3 65:1 67', '41 69 69 70 69:6',
      '46 70:3 69:1 67 69:3 67:1 65', '41 65:6 65:4 0',
    ],
    response: [
      '46 70:4 69 67:4 69', '41 65:6 69:4 0',
      '48 72 72 70 69 67 65', '41 65:6 0 67 69',
      '46 70:3 72:1 70 69:4 67', '48 72:4 70 69 67:4',
      '48 67:3 69:1 67 65 64 62', '41 65:6 0 65 67',
    ],
  },
  {
    name: 'اُف دلم', bpm: 63, voice: 'santur', // X, pp. 40–41
    theme: [
      '50 69:6 69:4 67', '50 65 64 62 69:6',
      '45 69 69 67 65 64 62', '50 69 69 67 65 64 62',
      '45 69:6 67 65 64', '50 62:6 62 62 62',
      '45 64 64 62 65 64 62', '50 64 64 62 65 64 62',
    ],
    response: [
      '50 65:6 69:4 67', '48 67:3 69:1 67 65:4 64',
      '45 64:4 65 64:4 61', '50 62:8 0:4',
      '50 74:4 72 69:6', '43 70:3 69:1 67 65:6',
      '45 64 65 64 62:4 61', '50 62:6 0:4 65',
    ],
  },
  {
    name: 'به یک نگاه مرحمت', bpm: 92, voice: 'setar', // XI, pp. 44–45
    theme: [
      '50 62:3 61:1 62 64 64 64', '45 64:3 62:1 64 66 64 62',
      '50 64 66 67 69 67 66', '43 67 67 67 66 62 62',
      '45 64 64 64 66 64 62', '50 64 64 64 66 64 62',
      '45 66 64 62 64 64 64', '50 66 64 62 62:4 61',
    ],
    response: [
      '50 69 69 69 69 69 69', '45 69 67 66 69 67 66',
      '43 67:6 67:4 62', '50 66 64 62 64 64 64',
      '50 66:3 67:1 69 74:4 72', '43 71:4 69 67:4 66',
      '45 64 66 67 69 67 64', '50 62:6 0:4 61',
    ],
  },
];

// Generate five shared mono one-shots only once per audio context. Decaying
// resonators give each course a slightly different tuning and decay. Playback
// uses native buffer sources, with no real-time JS signal processing.
const radifCache = new WeakMap();
function radifBank(context) {
  if (radifCache.has(context)) return radifCache.get(context);
  const rate = 22050;
  function sample(pitch, seconds, partials, noise) {
    const buffer = context.createBuffer(1, Math.ceil(seconds * rate), rate);
    const x = buffer.getChannelData(0);
    const fundamental = 440 * 2 ** ((pitch - 69) / 12);
    for (const [ratio, volume, decay] of partials) {
      const w = 2 * Math.PI * fundamental * ratio / rate;
      const damping = Math.exp(-1 / (rate * decay));
      const a = 2 * damping * Math.cos(w);
      const b = damping * damping;
      let prev = 0, value = Math.sin(w) * volume;
      const end = Math.min(x.length, Math.ceil(8 * decay * rate));
      for (let i = 0; i < end; i++) {
        x[i] += value;
        const next = a * value - b * prev;
        prev = value;
        value = next;
      }
    }
    // Brief plectrum noise, quiet early reflections and pop-free endpoints.
    let seed = 31, peak = 0;
    for (let i = 0; i < x.length; i++) {
      seed = Math.imul(seed, 16807) | 0;
      noise *= .994;
      x[i] += noise * seed / 2147483648;
      if (i >= 748) x[i] += .12 * x[i - 748];
      if (i >= 1334) x[i] -= .07 * x[i - 1334];
      x[i] *= Math.min(1, i / 29, (x.length - 1 - i) / 480);
      peak = Math.max(peak, Math.abs(x[i]));
    }
    for (let i = 0; i < x.length; i++) x[i] /= peak;
    return { buffer, pitch };
  }
  const bank = {
    setar: sample(67, 1.22, [
      [1, 1, .27], [1.004, .28, .19], [2.001, .48, .12], [3.002, .42, .11],
      [4.01, .19, .095], [6.02, .24, .04], [8.03, .12, .032],
    ], .24),
    santur: sample(67, 1.88, [
      [.997, .39, .33], [1, .85, .46], [1.004, .35, .28], [2.002, .51, .3],
      [2.009, .22, .22], [3.012, .35, .18], [4.03, .2, .105], [6.05, .135, .08],
    ], .12),
    bass: sample(45, 1.56, [
      [1, 1, .36], [2.001, .68, .245], [3.006, .46, .17], [4.02, .18, .1], [5.02, .11, .09],
    ], .09),
    tom: sample(45, .4, [[1, 1, .09], [1.53, .55, .055], [2.21, .4, .02]], .32),
    bak: sample(62, .18, [[1, .72, .036], [1.85, .53, .027], [2.97, .6, .016]], 1.05),
  };
  radifCache.set(context, bank);
  return bank;
}

function radifScore(tune) {
  const unit = 10 / tune.bpm;
  const notes = [];
  const reply = tune.voice === 'setar' ? 'santur' : 'setar';
  // Theme, answer, ornamented reprise, closing response. A held melody
  // leaves space for the second instrument to play a short tremolo (riz).
  const bars = [...tune.theme, ...tune.response.slice(0, 4), ...tune.theme, ...tune.response.slice(4)];
  bars.forEach((bar, index) => {
    const add = (at, voice, pitch, gain, gate) => {
      notes.push({ time: (index * 12 + at) * unit, voice, pitch, gain, gate: gate * unit });
    };
    const answer = index % 12 >= 8;
    const varied = index >= 12;
    const voice = answer ? reply : tune.voice;
    const [root, ...line] = bar.split(' ');
    const low = +root;
    add(0, 'bass', low, .195, 8);
    if (index % 4 !== 3) add(6.09, 'bass', low + 7, answer ? .072 : .096, 4);
    if (varied && !answer) add(3, reply, low + 12, .055, 3);
    if (!answer && (varied || index % 2 === 0)) {
      add(.04, 'tom', 45, .135, 4);
      add(6, 'bak', 62, .078, 2);
      if (varied && index % 2) add(10, 'bak', 61, .047, 2);
    }
    let at = 0;
    for (const token of line) {
      const [pitch, length = 2] = token.split(':').map(Number);
      if (pitch) {
        const accent = at === 0 ? 1 : at === 6 ? .93 : length === 1 ? .61 : .78;
        const offset = (at % 3 === 2 ? .075 : 0) + (index % 3) * .025;
        const volume = (answer ? .215 : .26) * accent;
        add(at + offset, voice, pitch, volume, length + .6);
        if (varied && length >= 4 && !answer) {
          add(at + 1.5, voice, pitch, .096, 1.7);
          add(at + 2.12, voice, pitch, .074, 2);
        }
        if (answer && length >= 6) add(at + 3.2, tune.voice, pitch - 12, .09, 2.8);
      }
      at += length;
    }
  });
  return { notes: notes.sort((a, b) => a.time - b.time), duration: bars.length * 12 * unit };
}

export function playRadif(context, destination, index) {
  const { notes, duration } = radifScore(tunes[index] || tunes[0]);
  const bank = radifBank(context);
  const output = context.createGain();
  output.connect(destination);
  const active = new Set();
  let stopped = false;
  let start = context.currentTime + .04;
  let cursor = 0;

  function strike(note, when) {
    const sample = bank[note.voice];
    const source = context.createBufferSource();
    source.buffer = sample.buffer;
    source.playbackRate.value = 2 ** ((note.pitch - sample.pitch) / 12);
    const level = context.createGain();
    level.gain.setValueAtTime(note.gain, when);
    level.gain.setValueAtTime(note.gain, when + note.gate);
    level.gain.linearRampToValueAtTime(0, when + note.gate + .11);
    source.connect(level);
    level.connect(output);
    active.add(source);
    source.onended = () => {
      source.disconnect();
      level.disconnect();
      active.delete(source);
      if (stopped && !active.size) output.disconnect();
    };
    source.start(when);
    source.stop(when + note.gate + .12);
  }

  // Advance against the audio clock, never the polling interval. Schedule
  // across the loop edge and skip stale events after a long main-thread stall.
  function pump() {
    if (stopped) return;
    if (context.state === 'closed') return stop();
    const now = context.currentTime;
    if (now >= start + duration) {
      start += Math.floor((now - start) / duration) * duration;
      cursor = 0;
    }
    while (start + notes[cursor].time < now + .24) {
      const note = notes[cursor++];
      const when = start + note.time;
      if (when >= now) strike(note, when);
      if (cursor === notes.length) {
        cursor = 0;
        start += duration;
      }
    }
  }
  function stop() {
    if (stopped) return;
    stopped = true;
    clearInterval(timer);
    const now = context.currentTime;
    const fade = context.state === 'running' ? .035 : 0;
    output.gain.setValueAtTime(1, now);
    output.gain.linearRampToValueAtTime(0, now + fade);
    for (const source of active) source.stop(now + fade);
    if (!fade || !active.size) output.disconnect();
  }
  const timer = setInterval(pump, 75);
  pump();
  return stop;
}
