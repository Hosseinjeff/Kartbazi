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
  function paint() {
    const { surface, face, back } = values;
    if (document.body) {
      Object.assign(document.body.dataset, { surface, face, cardBack: back });
    }
    for (const [field, group] of inputs) {
      for (const input of group) input.checked = input.value === values[field];
    }
  }
  function set(field, value) {
    const group = appearanceGroups[field];
    if (!group || !Object.hasOwn(group.choices, value)) return;
    values[field] = value;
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
    document.body.appendChild(dialog);
    opener.addEventListener('click', () => {
      if (!dialog.open) dialog.showModal();
    });
  }

  return { values, set };
}
