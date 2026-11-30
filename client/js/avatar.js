import { t } from './i18n.js';
import { COLORS, SHAPES } from './profile.js';

/** Pastille d'avatar : la forme est rendue en CSS, son nom sert d'alternative textuelle. */
export function avatarElement(avatar) {
  const el = document.createElement('span');
  el.className = `avatar avatar--${avatar.shape} avatar--${avatar.color}`;
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', `${t(`shape.${avatar.shape}`)} ${t(`color.${avatar.color}`)}`);
  return el;
}

/**
 * Choix du pion : deux groupes de vrais boutons radio (clavier et lecteur d'écran
 * fonctionnent d'office), dessinés comme des pions posés sur la table.
 * Renvoie une fonction qui lit le pion choisi.
 */
export function mountAvatarPicker(container, avatar, onChange = () => {}) {
  const current = { ...avatar };
  container.replaceChildren();
  container.classList.add('pawns');

  const preview = document.createElement('div');
  preview.className = 'pawns__preview';

  const groups = [
    ['shape', SHAPES, 'home.avatar.shape'],
    ['color', COLORS, 'home.avatar.color'],
  ];
  const fieldsets = groups.map(([key, values, legendKey]) => {
    const set = document.createElement('fieldset');
    set.className = `pawns__set pawns__set--${key}`;
    const legend = document.createElement('legend');
    legend.textContent = t(legendKey);
    set.append(legend);
    const row = document.createElement('div');
    row.className = 'pawns__row';
    for (const value of values) {
      const label = document.createElement('label');
      label.className = 'pawn';
      const input = document.createElement('input');
      input.type = 'radio';
      input.name = `pawn-${key}-${container.id}`;
      input.value = value;
      input.className = 'sr-only';
      input.checked = current[key] === value;
      input.addEventListener('change', () => {
        current[key] = value;
        paint();
        onChange({ ...current });
      });
      const name = document.createElement('span');
      name.className = 'sr-only';
      name.textContent = t(`${key}.${value}`);
      const face = document.createElement('span');
      face.className = 'pawn__face';
      face.dataset[key] = value;
      label.append(input, face, name);
      row.append(label);
    }
    set.append(row);
    return set;
  });

  function paint() {
    for (const face of container.querySelectorAll('.pawn__face')) {
      const shape = face.dataset.shape ?? current.shape;
      const color = face.dataset.color ?? current.color;
      face.replaceChildren(avatarElement({ shape, color }));
      face.firstChild.removeAttribute('role');
      face.firstChild.removeAttribute('aria-label');
    }
    preview.replaceChildren(avatarElement(current));
  }

  container.append(preview, ...fieldsets);
  paint();
  return () => ({ ...current });
}
