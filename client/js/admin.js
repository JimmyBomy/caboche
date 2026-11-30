import { t } from './i18n.js';
import { setupTextSize } from './textsize.js';

const $ = (id) => document.getElementById(id);
setupTextSize($('text-size'));

const THEMES = [
  'geographie',
  'pays',
  'monuments',
  'france',
  'regions',
  'histoire',
  'philo',
  'religions',
  'mythologie',
  'sciences',
  'maths',
  'espace',
  'corps',
  'inventions',
  'cinema',
  'bd',
  'musique',
  'sport',
  'transports',
  'jeux-video',
  'jeux',
  'internet',
  'streaming',
  'langue',
  'langues',
  'gastronomie',
  'fetes',
  'art',
  'animaux',
  'nature',
  'marques',
  'mode',
  'ardennes',
];
const KEY = 'caboche.admin';
let password = '';
let items = [];
let filter = 'pending';

try {
  password = sessionStorage.getItem(KEY) ?? '';
} catch {
  password = '';
}

async function api(path, options = {}) {
  const res = await fetch(path, {
    ...options,
    headers: { 'Content-Type': 'application/json', 'X-Admin-Password': password },
  });
  if (res.status === 401) throw new Error('unauthorized');
  if (!res.ok) throw new Error(String(res.status));
  return res.json();
}

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

function field(labelText, input) {
  const wrap = el('div', 'review-field');
  const id = `f-${Math.random().toString(36).slice(2)}`;
  input.id = id;
  const label = el('label', null, labelText);
  label.htmlFor = id;
  wrap.append(label, input);
  return wrap;
}

function render() {
  const list = $('items');
  list.replaceChildren();
  const shown = items.filter((i) => i.status === filter);
  $('empty').hidden = shown.length > 0;
  for (const item of shown) {
    const li = el('li', 'panel review-item');
    const prompt = el('textarea');
    prompt.rows = 2;
    prompt.value = item.prompt;
    const answers = el('input');
    answers.value = item.answers;
    const theme = el('select');
    for (const th of THEMES) {
      const o = el('option', null, t(`theme.${th}`));
      o.value = th;
      o.selected = th === item.theme;
      theme.append(o);
    }
    const diff = el('select');
    for (const [v, label] of [
      [1, 'Facile'],
      [2, 'Normal'],
      [3, 'Corsé'],
    ]) {
      const o = el('option', null, label);
      o.value = String(v);
      o.selected = v === item.difficulty;
      diff.append(o);
    }
    const row = el('div', 'review-row');
    row.append(field('Thème', theme), field('Difficulté', diff));
    li.append(
      field('Question', prompt),
      field('Réponses (séparées par des virgules)', answers),
      row,
    );
    const meta = [
      item.author && `par ${item.author}`,
      new Date(item.createdAt).toLocaleString('fr-FR'),
    ]
      .filter(Boolean)
      .join(', ');
    li.append(el('p', 'hint', meta));
    if (item.source) {
      const a = el('a', null, item.source);
      a.href = item.source;
      a.rel = 'noopener noreferrer nofollow';
      a.target = '_blank';
      const p = el('p', 'hint');
      p.append('Source : ', a);
      li.append(p);
    }
    const actions = el('div', 'host-end');
    const send = (status) => async () => {
      try {
        const { item: updated } = await api(`/api/admin/suggestions/${item.id}`, {
          method: 'POST',
          body: JSON.stringify({
            status,
            prompt: prompt.value.trim(),
            answers: answers.value.trim(),
            theme: theme.value,
            difficulty: Number(diff.value),
          }),
        });
        items = items.map((i) => (i.id === updated.id ? updated : i));
        render();
      } catch {
        li.append(el('p', 'error', "Ça n'a pas marché, vérifie les champs."));
      }
    };
    if (item.status !== 'accepted') {
      const ok = el('button', 'primary', 'Accepter et mettre en jeu');
      ok.type = 'button';
      ok.addEventListener('click', send('accepted'));
      actions.append(ok);
    }
    if (item.status !== 'rejected') {
      const no = el('button', null, item.status === 'accepted' ? 'Retirer du jeu' : 'Refuser');
      no.type = 'button';
      no.addEventListener('click', send('rejected'));
      actions.append(no);
    }
    li.append(actions);
    list.append(li);
  }
  for (const chip of document.querySelectorAll('[data-filter]')) {
    const n = items.filter((i) => i.status === chip.dataset.filter).length;
    chip.setAttribute('aria-pressed', String(chip.dataset.filter === filter));
    chip.dataset.count = String(n);
  }
}

async function open() {
  try {
    const data = await api('/api/admin/suggestions');
    items = data.items;
    try {
      sessionStorage.setItem(KEY, password);
    } catch {
      // Sans stockage, il faudra retaper le mot de passe au prochain rechargement.
    }
    $('login').hidden = true;
    $('review').hidden = false;
    render();
  } catch (e) {
    $('login').hidden = false;
    $('login-error').textContent =
      e.message === 'unauthorized' ? 'Mot de passe incorrect.' : 'Le serveur ne répond pas.';
  }
}

$('login').addEventListener('submit', (event) => {
  event.preventDefault();
  password = $('password').value;
  void open();
});

for (const chip of document.querySelectorAll('[data-filter]')) {
  chip.addEventListener('click', () => {
    filter = chip.dataset.filter;
    render();
  });
}

if (password) void open();
