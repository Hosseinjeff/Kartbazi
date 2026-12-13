const appearanceKey = 'kartbazi-appearance';
export const tableSurfaces = {
  felt: 'میز سبز',
  tea: 'میز چای',
  tabriz: 'فرش تبریز',
  isfahan: 'فرش اصفهان',
};
const cardFaces = { classic: 'کلاسیک', miniature: 'نقش ایرانی', contrast: 'خوانا' };
const cardBacks = { equipped: 'پیش‌فرض', lapis: 'لاجوردی', pomegranate: 'اناری', tile: 'فیروزه‌ای' };
const practiceLevels = { easy: 'آسان', normal: 'معمولی', hard: 'سخت' };
const appearanceGroups = {
  surface: { title: 'فضای بازی', choices: tableSurfaces, fallback: 'felt' },
  face: { title: 'روی ورق', choices: cardFaces, fallback: 'classic' },
  back: { title: 'پشت ورق', choices: cardBacks, fallback: 'equipped' },
  difficulty: { title: 'سختی بازی با بات‌ها', choices: practiceLevels, fallback: 'normal' },
  motion: { title: 'جلوه‌های میز', choices: { on: 'روشن', off: 'خاموش' }, fallback: 'on' },
};

const sceneDetails = {
  felt: '<i class="scene-card"></i><i class="scene-card"></i><i class="scene-card"></i>' +
    '<i class="scene-sheen"></i>',
  tea: '<i class="tea-tray"></i><i class="tea-pot"></i><i class="tea-stream"></i>' +
    '<i class="tea-glass tea-glass--second"></i><i class="tea-glass"></i>' +
    '<i class="tea-drop"></i><i class="tea-spill"></i>' +
    '<i class="tea-steam"></i><i class="tea-steam"></i>',
  tabriz: '<i class="rug-stitch"></i><i class="rug-stitch"></i><i class="rug-stitch"></i>',
  isfahan: '<i class="rug-blossom"></i><i class="rug-blossom"></i><i class="rug-blossom"></i>',
};

export function readAppearance() {
  let saved;
  try {
    saved = JSON.parse(localStorage.getItem(appearanceKey));
  } catch {
    saved = null;
  }
  return Object.fromEntries(Object.entries(appearanceGroups).map(([field, group]) => [
    field, Object.hasOwn(group.choices, saved?.[field]) ? saved[field] : group.fallback,
  ]));
}

export function appearanceChoice(field, value, label, tag = 'label') {
  const choice = document.createElement(tag);
  choice.className = 'appearance-choice';
  choice.dataset.field = field;
  choice.dataset.value = value;
  if (tag === 'button') choice.type = 'button';
  const swatch = document.createElement('span');
  swatch.className = 'appearance-swatch';
  swatch.setAttribute('aria-hidden', 'true');
  if (field === 'face') swatch.textContent = 'A ♠';
  const caption = document.createElement('span');
  caption.textContent = label;
  choice.append(swatch, caption);
  return choice;
}

export function mountAppearance(opener, { practice = false } = {}) {
  const values = readAppearance();
  const inputs = new Map();
  const board = document.getElementById('felt');
  const scores = document.getElementById('scoreSheet');
  if (scores) {
    document.addEventListener('click', event => {
      if (scores.open && !scores.contains(event.target)) scores.open = false;
    });
    document.addEventListener('keydown', event => {
      if (scores.open && event.key === 'Escape') {
        scores.open = false;
        scores.querySelector('summary').focus();
      }
    });
  }
  const reducedMotion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  let scene;
  let replay;
  let pendingScene = false;

  function canPlayScene() {
    return board && values.motion === 'on' && !reducedMotion?.matches;
  }
  function clearScene() {
    scene?.remove();
    scene = null;
  }
  function playScene() {
    clearScene();
    if (!canPlayScene() || document.visibilityState === 'hidden') return;
    scene = document.createElement('div');
    scene.className = 'table-scene';
    scene.dataset.scene = values.surface;
    scene.setAttribute('aria-hidden', 'true');
    scene.innerHTML = sceneDetails[values.surface];
    scene.addEventListener('animationend', (event) => {
      if (event.target === scene) clearScene();
    });
    board.appendChild(scene);
  }
  function updateMotionSupport() {
    if (replay) replay.hidden = !canPlayScene();
    if (!canPlayScene()) clearScene();
  }

  function paint() {
    const { surface, face, back } = values;
    if (document.body) {
      Object.assign(document.body.dataset, { surface, face, cardBack: back, motion: values.motion });
    }
    for (const [field, group] of inputs) {
      for (const input of group) input.checked = input.value === values[field];
    }
    updateMotionSupport();
  }
  function set(field, value) {
    const group = appearanceGroups[field];
    if (!group || !Object.hasOwn(group.choices, value)) return;
    values[field] = value;
    if (field === 'surface' || field === 'motion') {
      clearScene();
      pendingScene = true;
    }
    paint();
    try {
      localStorage.setItem(appearanceKey, JSON.stringify(values));
    } catch {
      // Styling remains available for the current page.
    }
    document.dispatchEvent(new CustomEvent('kartbazi:appearance', { detail: { ...values } }));
  }
  paint();

  if (opener && typeof document.createElement('dialog').showModal === 'function') {
    const dialog = document.createElement('dialog');
    dialog.className = 'club-dialog appearance-dialog';
    dialog.setAttribute('aria-labelledby', 'appearanceTitle');
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'icon-button appearance-close';
    close.setAttribute('aria-label', 'بستن');
    close.textContent = '×';
    close.addEventListener('click', () => dialog.close());
    const title = document.createElement('h2');
    title.id = 'appearanceTitle';
    title.textContent = 'ظاهر میز و ورق';
    dialog.append(close, title);

    for (const [field, group] of Object.entries(appearanceGroups)) {
      if (field === 'difficulty' && !practice) continue;
      if (field === 'motion' && !board) continue;
      const fieldset = document.createElement('fieldset');
      fieldset.className = 'appearance-options';
      const legend = document.createElement('legend');
      legend.textContent = field === 'difficulty' && document.body.classList.contains('game-page')
        ? 'سختی مسابقهٔ بعد'
        : group.title;
      fieldset.appendChild(legend);
      const options = document.createElement('div');
      options.className = 'appearance-grid';
      inputs.set(field, []);
      for (const [value, label] of Object.entries(group.choices)) {
        const input = document.createElement('input');
        input.type = 'radio';
        input.name = field;
        input.value = value;
        input.checked = values[field] === value;
        input.addEventListener('change', () => set(field, value));
        const choice = appearanceChoice(field, value, label);
        choice.prepend(input);
        options.appendChild(choice);
        inputs.get(field).push(input);
      }
      fieldset.appendChild(options);
      dialog.appendChild(fieldset);
    }
    if (board) {
      replay = document.createElement('button');
      replay.type = 'button';
      replay.className = 'club-button club-secondary scene-replay';
      replay.textContent = 'نمایش جلوهٔ میز';
      replay.addEventListener('click', () => {
        pendingScene = true;
        dialog.close();
      });
      dialog.appendChild(replay);
      dialog.addEventListener('close', () => {
        if (pendingScene) playScene();
        pendingScene = false;
      });
      updateMotionSupport();
    }
    document.body.appendChild(dialog);
    opener.addEventListener('click', () => {
      if (!dialog.open) dialog.showModal();
    });
  }

  if (board) {
    reducedMotion?.addEventListener?.('change', updateMotionSupport);
    playScene();
  }
  return { values, set };
}
