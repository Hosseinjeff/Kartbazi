const audioFlags = { music: 'pasur-music', effects: 'pasur-sfx' };
let tableAudio;
let musicTimer;
let melodyIndex = 0;
const melody = [220, 0, 261.63, 293.66, 0, 329.63, 293.66, 261.63, 220, 0, 196, 220, 0, 0, 0, 0];

function audioPreference(name) {
  try {
    const saved = localStorage.getItem(audioFlags[name]);
    return saved === null ? name === 'effects' : saved === 'on';
  } catch {
    return name === 'effects';
  }
}

function pluck(frequency, duration, volume, delay = 0) {
  if (tableAudio?.state !== 'running') return;
  const time = tableAudio.currentTime + delay;
  const tone = tableAudio.createOscillator();
  const envelope = tableAudio.createGain();
  tone.type = 'triangle';
  tone.frequency.value = frequency;
  envelope.gain.setValueAtTime(0.001, time);
  envelope.gain.exponentialRampToValueAtTime(volume, time + 0.008);
  envelope.gain.exponentialRampToValueAtTime(0.001, time + duration);
  tone.connect(envelope);
  envelope.connect(tableAudio.destination);
  tone.start(time);
  tone.stop(time + duration);
}

export function playTableSound(event) {
  if (!audioPreference('effects')) return;
  if (event === 'trick') {
    pluck(330, 0.15, 0.027);
    pluck(440, 0.19, 0.021, 0.075);
  } else {
    pluck(205, 0.075, 0.024);
  }
}

export function wireTableAudio(musicButton, musicToggle, effectsToggle) {
  if (!musicButton || !musicToggle || !effectsToggle) return;
  musicToggle.checked = audioPreference('music');
  effectsToggle.checked = audioPreference('effects');

  function updateMusic() {
    musicButton.textContent = musicToggle.checked ? '♪' : '♫';
    musicButton.setAttribute('aria-pressed', String(musicToggle.checked));
    musicButton.setAttribute('aria-label', musicToggle.checked ? 'خاموش کردن موسیقی' : 'روشن کردن موسیقی');
    if (!musicToggle.checked || document.hidden) {
      clearInterval(musicTimer);
      musicTimer = null;
    } else if (tableAudio?.state === 'running' && !musicTimer) {
      musicTimer = setInterval(() => {
        const frequency = melody[melodyIndex];
        melodyIndex = (melodyIndex + 1) % melody.length;
        if (frequency) pluck(frequency, 0.48, 0.014);
      }, 380);
    }
  }

  function unlockAudio() {
    const Context = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!Context) return;
    try {
      tableAudio ??= new Context();
      tableAudio.resume().then(updateMusic).catch(() => {});
    } catch {
      // The game still works on browsers without audio output.
    }
  }

  function store(name, value) {
    try {
      localStorage.setItem(audioFlags[name], value ? 'on' : 'off');
    } catch {
      // The current control remains usable without storage.
    }
  }

  musicButton.addEventListener('click', () => {
    musicToggle.checked = !musicToggle.checked;
    store('music', musicToggle.checked);
    unlockAudio();
    updateMusic();
  });
  musicToggle.addEventListener('change', () => {
    store('music', musicToggle.checked);
    unlockAudio();
    updateMusic();
  });
  effectsToggle.addEventListener('change', () => store('effects', effectsToggle.checked));
  document.addEventListener('pointerdown', unlockAudio, { once: true });
  document.addEventListener('keydown', unlockAudio, { once: true });
  document.addEventListener('visibilitychange', updateMusic);
  updateMusic();
}
