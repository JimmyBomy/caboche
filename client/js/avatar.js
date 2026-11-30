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

export function fillAvatarSelects(shapeSelect, colorSelect, avatar) {
  for (const [select, values, prefix, current] of [
    [shapeSelect, SHAPES, 'shape', avatar.shape],
    [colorSelect, COLORS, 'color', avatar.color],
  ]) {
    select.replaceChildren();
    for (const value of values) {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = t(`${prefix}.${value}`);
      option.selected = value === current;
      select.append(option);
    }
  }
}
