import { mountAppearance, tableSurfaces, appearanceChoice } from './table-settings.js';

const appearance = mountAppearance(document.getElementById('appearanceBtn'), { practice: true });
const gallery = document.getElementById('sceneGallery');
for (const [value, label] of Object.entries(tableSurfaces)) {
  const button = appearanceChoice('surface', value, label, 'button');
  button.addEventListener('click', () => appearance.set('surface', value));
  gallery.appendChild(button);
}
function markSurface(surface) {
  for (const button of gallery.children) {
    button.setAttribute('aria-pressed', String(button.dataset.value === surface));
  }
}
markSurface(appearance.values.surface);
document.addEventListener('kartbazi:appearance', ({ detail }) => markSurface(detail.surface));

document.getElementById('rulesBtn').addEventListener('click', () => {
  document.getElementById('rulesDialog').showModal();
});

try {
  const name = localStorage.getItem('pasur-name')?.trim();
  if (name) document.getElementById('clubAvatar').textContent = [...name][0];
} catch {
  // Practice mode also works when storage is disabled.
}
