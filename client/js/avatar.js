import { t } from './i18n.js';
import { COLORS, EXTRAS, EYES, MOUTHS, SHAPES, randomAvatar } from './profile.js';

/*
 * Les pions de Caboche : une silhouette de couleur, un visage dessiné à l'encre
 * et un accessoire. Tout est en SVG, dessiné ici : rien à charger, rien à modérer.
 */
const SVG = 'http://www.w3.org/2000/svg';
const INK = '#14262e';

/** Silhouette, et où poser le visage (centre, échelle) et les chapeaux (haut, demi-largeur). */
const BODIES = {
  rond: { d: 'M32 8a26 26 0 1 1 0 52a26 26 0 1 1 0-52z', face: [32, 35, 1], top: [9, 13] },
  carre: {
    d: 'M19 9h26a12 12 0 0 1 12 12v26a12 12 0 0 1-12 12H19A12 12 0 0 1 7 47V21A12 12 0 0 1 19 9z',
    face: [32, 35, 1],
    top: [9, 17],
  },
  triangle: {
    d: 'M28.5 9.5a4 4 0 0 1 7 0l24 44a4 4 0 0 1-3.5 6H8a4 4 0 0 1-3.5-6z',
    face: [32, 43, 0.78],
    top: [8, 6],
  },
  losange: {
    d: 'M29 6.5a4 4 0 0 1 6 0l23.5 25a4 4 0 0 1 0 5.5L35 62a4 4 0 0 1-6 0L5.5 37a4 4 0 0 1 0-5.5z',
    face: [32, 35, 0.85],
    top: [6, 6],
  },
  etoile: {
    d: 'M32 5l7.6 15.8 17.4 2.4-12.7 12.1 3.1 17.3L32 44.4l-15.4 8.2 3.1-17.3L7 23.2l17.4-2.4z',
    face: [32, 31, 0.62],
    top: [6, 5],
  },
  goutte: { d: 'M32 9h24v26a24 24 0 1 1-24-26z', face: [32, 36, 1], top: [10, 14] },
};

const el = (tag, attrs = {}) => {
  const node = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  return node;
};

const stroke = (d, width = 2.6) =>
  el('path', {
    d,
    fill: 'none',
    stroke: INK,
    'stroke-width': width,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
  });

/** Un œil, dessiné autour de (0, 0). `side` vaut -1 à gauche, 1 à droite. */
function eye(kind, side) {
  switch (kind) {
    case 'ronds': {
      const g = el('g');
      g.append(el('circle', { r: 5.6, fill: '#fff', stroke: INK, 'stroke-width': 1.6 }));
      g.append(el('circle', { cx: 0.8 * side, cy: 1, r: 2.7, fill: INK }));
      return g;
    }
    case 'rieurs':
      return stroke('M-4 1.5Q0-4 4 1.5');
    case 'clin':
      return side < 0 ? el('circle', { r: 3.2, fill: INK }) : stroke('M-4 0.5H4');
    case 'mi-clos': {
      const g = el('g');
      g.append(el('path', { d: 'M-4.6 -0.5a4.6 4.6 0 0 0 9.2 0z', fill: INK }));
      g.append(stroke('M-5.2-0.5H5.2', 2));
      return g;
    }
    case 'coeurs':
      return el('path', {
        d: 'M0 4.2C-1.5 2.8-5 0.6-5-2.2a2.6 2.6 0 0 1 5-1 2.6 2.6 0 0 1 5 1c0 2.8-3.5 5-5 6.4z',
        fill: '#d2461f',
        stroke: INK,
        'stroke-width': 1,
      });
    default:
      return el('circle', { r: 3.2, fill: INK });
  }
}

function mouth(kind) {
  switch (kind) {
    case 'rire':
      return el('path', { d: 'M-8 -1Q0 13 8 -1z', fill: INK, 'stroke-linejoin': 'round' });
    case 'oh':
      return el('ellipse', { rx: 3.4, ry: 4.2, cy: 1, fill: INK });
    case 'langue': {
      const g = el('g');
      g.append(
        el('path', {
          d: 'M-2.8 2.2v2.6a2.8 2.8 0 0 0 5.6 0v-2.6z',
          fill: '#e8545f',
          stroke: INK,
          'stroke-width': 1.4,
        }),
      );
      g.append(stroke('M-7 0Q0 5.5 7 0'));
      return g;
    }
    case 'moue':
      return stroke('M-6 3Q0-2 6 3');
    case 'dents': {
      const g = el('g');
      g.append(el('rect', { x: -7.5, y: -2.5, width: 15, height: 8, rx: 3, fill: INK }));
      g.append(el('rect', { x: -5.5, y: -1.2, width: 11, height: 3, rx: 1, fill: '#fff' }));
      return g;
    }
    default:
      return stroke('M-7 0Q0 7 7 0');
  }
}

/** Accessoire. Les chapeaux se posent sur le haut de la silhouette, le reste sur le visage. */
function extra(kind, body) {
  const [fx, fy, s] = body.face;
  const [top, half] = body.top;
  const g = el('g');
  switch (kind) {
    case 'lunettes': {
      g.setAttribute('transform', `translate(${fx} ${fy - 4 * s}) scale(${s})`);
      g.append(
        el('circle', {
          cx: -9,
          r: 6.5,
          fill: 'rgba(255,255,255,0.35)',
          stroke: INK,
          'stroke-width': 2.4,
        }),
      );
      g.append(
        el('circle', {
          cx: 9,
          r: 6.5,
          fill: 'rgba(255,255,255,0.35)',
          stroke: INK,
          'stroke-width': 2.4,
        }),
      );
      g.append(stroke('M-2.5-0.5Q0-2 2.5-0.5', 2.2));
      return g;
    }
    case 'moustache':
      g.setAttribute('transform', `translate(${fx} ${fy + 4 * s}) scale(${s})`);
      g.append(
        el('path', {
          d: 'M0 0C-3-3-7-3-10 1C-12 3.5-14 3-15 1C-14 6-7 6.5 0 2C7 6.5 14 6 15 1C14 3 12 3.5 10 1C7-3 3-3 0 0z',
          fill: INK,
        }),
      );
      return g;
    case 'beret':
      g.append(
        el('path', {
          d: `M${32 - 15} ${top + 3}C${32 - 14} ${top - 7} ${32 + 18} ${top - 8} ${32 + 17} ${top + 2}C${32 + 9} ${top + 5} ${32 - 8} ${top + 6} ${32 - 15} ${top + 3}z`,
          fill: '#d2461f',
          stroke: INK,
          'stroke-width': 2,
        }),
      );
      g.append(stroke(`M32 ${top - 5}l1.5-3.5`, 2.4));
      return g;
    case 'casquette': {
      const w = Math.max(11, Math.min(15, half + 4));
      g.append(
        el('path', {
          d: `M${32 - w} ${top + 4}a${w} ${w * 0.75} 0 0 1 ${w * 2} 0z`,
          fill: '#2f6fd1',
          stroke: INK,
          'stroke-width': 2,
        }),
      );
      g.append(
        el('path', {
          d: `M${32 + w - 2} ${top + 4}h10a2 2 0 0 1 0 4h-12z`,
          fill: '#2f6fd1',
          stroke: INK,
          'stroke-width': 2,
          'stroke-linejoin': 'round',
        }),
      );
      return g;
    }
    case 'noeud':
      g.setAttribute('transform', `translate(${32 + Math.min(half, 9)} ${top + 2}) rotate(-12)`);
      g.append(
        el('path', {
          d: 'M0 0L-9-5.5v11zM0 0l9-5.5v11z',
          fill: '#e8545f',
          stroke: INK,
          'stroke-width': 1.8,
          'stroke-linejoin': 'round',
        }),
      );
      g.append(el('circle', { r: 2.4, fill: '#e8545f', stroke: INK, 'stroke-width': 1.6 }));
      return g;
    case 'antennes':
      g.append(stroke(`M28 ${top + 3}L23 ${top - 6}M36 ${top + 3}L41 ${top - 6}`, 2.2));
      g.append(
        el('circle', {
          cx: 23,
          cy: top - 6,
          r: 3,
          fill: '#f2c230',
          stroke: INK,
          'stroke-width': 1.6,
        }),
      );
      g.append(
        el('circle', {
          cx: 41,
          cy: top - 6,
          r: 3,
          fill: '#f2c230',
          stroke: INK,
          'stroke-width': 1.6,
        }),
      );
      return g;
    default:
      return null;
  }
}

/** Le dessin du pion seul (sans rôle d'image), pour l'aperçu et les cases du choix. */
export function pawnSvg(avatar) {
  const body = BODIES[avatar.shape] ?? BODIES.rond;
  const svg = el('svg', { viewBox: '-4 -8 72 72', 'aria-hidden': 'true', focusable: 'false' });
  svg.classList.add('pion');
  svg.append(el('path', { d: body.d, class: 'pion__corps' }));
  const [fx, fy, s] = body.face;
  const face = el('g', { transform: `translate(${fx} ${fy}) scale(${s})` });
  const left = el('g', { transform: 'translate(-8 -4)' });
  left.append(eye(avatar.eyes, -1));
  const right = el('g', { transform: 'translate(8 -4)' });
  right.append(eye(avatar.eyes, 1));
  const m = el('g', { transform: 'translate(0 8)' });
  m.append(mouth(avatar.mouth));
  face.append(left, right, m);
  svg.append(face);
  const acc = extra(avatar.extra, body);
  if (acc) svg.append(acc);
  return svg;
}

/** Description lisible d'un pion, pour les lecteurs d'écran. */
export function describeAvatar(avatar) {
  const parts = [t(`shape.${avatar.shape}`), t(`color.${avatar.color}`)];
  if (avatar.extra && avatar.extra !== 'aucun') parts.push(t(`extra.${avatar.extra}`));
  return parts.join(' ');
}

/** Pion d'un joueur : un dessin, son nom de forme et de couleur en alternative textuelle. */
export function avatarElement(avatar) {
  const wrap = document.createElement('span');
  wrap.className = `avatar avatar--${avatar.color}`;
  wrap.setAttribute('role', 'img');
  wrap.setAttribute('aria-label', describeAvatar(avatar));
  wrap.append(pawnSvg(avatar));
  return wrap;
}

const TRAITS = [
  ['shape', SHAPES, 'home.avatar.shape'],
  ['color', COLORS, 'home.avatar.color'],
  ['eyes', EYES, 'home.avatar.eyes'],
  ['mouth', MOUTHS, 'home.avatar.mouth'],
  ['extra', EXTRAS, 'home.avatar.extra'],
];

/**
 * Atelier du pion : un grand aperçu, des onglets (forme, couleur, yeux, bouche, accessoire)
 * et une rangée de vrais boutons radio où chaque case montre le pion avec ce trait.
 * Renvoie une fonction qui lit le pion choisi.
 */
export function mountAvatarPicker(container, avatar, onChange = () => {}) {
  const current = { ...avatar };
  container.replaceChildren();
  container.classList.add('atelier');
  const uid = container.id || 'pion';

  const preview = document.createElement('div');
  preview.className = 'atelier__apercu';

  const tabs = document.createElement('div');
  tabs.className = 'atelier__onglets';
  tabs.setAttribute('role', 'tablist');
  tabs.setAttribute('aria-label', t('home.avatar.traits'));

  const panels = document.createElement('div');
  panels.className = 'atelier__panneaux';

  const tabButtons = [];
  TRAITS.forEach(([key, values, labelKey], index) => {
    const tab = document.createElement('button');
    tab.type = 'button';
    tab.className = 'atelier__onglet';
    tab.id = `${uid}-tab-${key}`;
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-controls', `${uid}-panel-${key}`);
    tab.textContent = t(labelKey);
    tabs.append(tab);
    tabButtons.push(tab);

    const set = document.createElement('fieldset');
    set.className = 'atelier__panneau';
    set.id = `${uid}-panel-${key}`;
    set.setAttribute('role', 'tabpanel');
    set.setAttribute('aria-labelledby', tab.id);
    const legend = document.createElement('legend');
    legend.className = 'sr-only';
    legend.textContent = t(labelKey);
    set.append(legend);
    const row = document.createElement('div');
    row.className = 'atelier__cases';
    for (const value of values) {
      const label = document.createElement('label');
      label.className = 'atelier__case';
      const input = document.createElement('input');
      input.type = 'radio';
      input.name = `${uid}-${key}`;
      input.value = value;
      input.className = 'sr-only';
      input.addEventListener('change', () => {
        current[key] = value;
        paint();
        onChange({ ...current });
      });
      const face = document.createElement('span');
      face.className = 'atelier__face';
      face.dataset.trait = key;
      face.dataset.value = value;
      const name = document.createElement('span');
      name.className = 'sr-only';
      name.textContent = t(`${key}.${value}`);
      label.append(input, face, name);
      row.append(label);
    }
    set.append(row);
    panels.append(set);
    tab.addEventListener('click', () => select(index));
  });

  // Flèches gauche et droite pour passer d'un onglet à l'autre, comme le veut le motif « onglets ».
  tabs.addEventListener('keydown', (e) => {
    const i = tabButtons.indexOf(document.activeElement);
    if (i < 0) return;
    let next = null;
    if (e.key === 'ArrowRight') next = (i + 1) % tabButtons.length;
    if (e.key === 'ArrowLeft') next = (i - 1 + tabButtons.length) % tabButtons.length;
    if (e.key === 'Home') next = 0;
    if (e.key === 'End') next = tabButtons.length - 1;
    if (next === null) return;
    e.preventDefault();
    select(next);
    tabButtons[next].focus();
  });

  const dice = document.createElement('button');
  dice.type = 'button';
  dice.className = 'atelier__hasard';
  dice.textContent = t('home.avatar.random');
  dice.addEventListener('click', () => {
    Object.assign(current, randomAvatar());
    paint();
    onChange({ ...current });
    preview.classList.remove('atelier__apercu--saut');
    void preview.offsetWidth;
    preview.classList.add('atelier__apercu--saut');
  });

  function select(index) {
    tabButtons.forEach((tab, i) => {
      const on = i === index;
      tab.setAttribute('aria-selected', String(on));
      tab.tabIndex = on ? 0 : -1;
      panels.children[i].hidden = !on;
    });
  }

  function paint() {
    for (const input of container.querySelectorAll('input[type=radio]')) {
      const key = input.name.slice(uid.length + 1);
      input.checked = (current[key] ?? TRAITS.find(([k]) => k === key)[1][0]) === input.value;
    }
    for (const face of container.querySelectorAll('.atelier__face')) {
      const look = { ...current, [face.dataset.trait]: face.dataset.value };
      face.replaceChildren(avatarElement(look));
      face.firstChild.removeAttribute('role');
      face.firstChild.removeAttribute('aria-label');
    }
    preview.replaceChildren(avatarElement(current));
  }

  const side = document.createElement('div');
  side.className = 'atelier__cote';
  side.append(preview, dice);
  const main = document.createElement('div');
  main.className = 'atelier__choix';
  main.append(tabs, panels);
  container.append(side, main);
  select(0);
  paint();
  return () => ({ ...current });
}
