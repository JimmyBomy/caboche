import { avatarElement } from './avatar.js';
import { loadPlayerId } from './profile.js';
import { setupTextSize } from './textsize.js';

const $ = (id) => document.getElementById(id);
setupTextSize($('text-size'));

const LABELS = {
  victoires: { one: 'victoire', many: 'victoires', rank: 'aux victoires' },
  parties: { one: 'partie', many: 'parties', rank: 'aux parties jouées' },
  temps: { one: '', many: '', rank: 'au temps de jeu' },
  bonnes: { one: 'bonne réponse', many: 'bonnes réponses', rank: 'aux bonnes réponses' },
  points: { one: 'point', many: 'points', rank: 'aux points' },
};

const number = new Intl.NumberFormat('fr-FR');
const plural = (n, one, many) => `${number.format(n)} ${n > 1 ? many : one}`;

/** 3 h 20, 45 min, ou moins d'une minute. */
function duration(ms) {
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 1) return "moins d'une minute";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return m ? `${number.format(h)} h ${String(m).padStart(2, '0')}` : `${number.format(h)} h`;
}

function mainValue(by, line) {
  if (by === 'temps') return duration(line.playMs);
  const value = {
    victoires: line.wins,
    parties: line.games,
    bonnes: line.correct,
    points: line.points,
  }[by];
  return plural(value, LABELS[by].one, LABELS[by].many);
}

/** Les autres chiffres de la ligne, sans répéter celui du classement choisi. */
function details(by, line) {
  const parts = [];
  if (by !== 'parties') parts.push(plural(line.games, 'partie', 'parties'));
  if (by !== 'victoires') parts.push(plural(line.wins, 'victoire', 'victoires'));
  if (by !== 'temps') parts.push(duration(line.playMs));
  if (by !== 'bonnes') parts.push(plural(line.correct, 'bonne réponse', 'bonnes réponses'));
  return parts.join(' · ');
}

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

let by = new URLSearchParams(location.search).get('par') ?? 'victoires';
if (!(by in LABELS)) by = 'victoires';
let me = null;

function renderTotals(totals) {
  if (!totals.games) {
    $('totals').textContent =
      'Aucune partie comptée pour le moment. La première table qui finit ouvre le classement.';
    return;
  }
  $('totals').textContent = [
    plural(totals.games, 'partie jouée', 'parties jouées'),
    `${duration(totals.playMs)} de jeu`,
    plural(totals.correct, 'bonne réponse', 'bonnes réponses'),
    plural(totals.players, 'joueur', 'joueurs'),
  ].join(', ');
}

function renderRanking(lines) {
  const list = $('ranking');
  list.replaceChildren();
  for (const line of lines) {
    const item = el('li', 'ranking__line');
    if (line.rank <= 3) item.classList.add(`ranking__line--${line.rank}`);
    const rank = el('span', 'ranking__rank', String(line.rank));
    rank.setAttribute('aria-label', `${line.rank}${line.rank === 1 ? 'er' : 'e'}`);
    const who = el('div', 'ranking__who');
    who.append(
      el('span', 'ranking__name', line.nickname),
      el('span', 'ranking__details', details(by, line)),
    );
    item.append(
      rank,
      avatarElement(line.avatar),
      who,
      el('span', 'ranking__value', mainValue(by, line)),
    );
    list.append(item);
  }
  list.setAttribute('aria-busy', 'false');
  $('ranking-empty').hidden = lines.length > 0;
  $('ranking-empty').textContent =
    by === 'victoires'
      ? 'Personne n’a encore gagné de partie comptée.'
      : 'Rien à classer pour le moment.';
}

function renderMe() {
  const box = $('me');
  if (!me) {
    box.hidden = true;
    $('me-empty').hidden = false;
    return;
  }
  box.hidden = false;
  $('me-empty').hidden = true;
  $('me-pawn').replaceChildren(avatarElement(me.avatar));
  $('me-title').textContent = me.nickname;
  const rank = me.ranks[by];
  $('me-rank').textContent = rank
    ? `${rank}${rank === 1 ? 'er' : 'e'} ${LABELS[by].rank}`
    : `Pas encore classé ${LABELS[by].rank}`;
  const rate = me.played ? Math.round((100 * me.correct) / me.played) : 0;
  const stats = [
    ['Parties', number.format(me.games)],
    ['Victoires', number.format(me.wins)],
    ['Podiums', number.format(me.podiums)],
    ['Temps de jeu', duration(me.playMs)],
    ['Bonnes réponses', number.format(me.correct)],
    ['Réussite', `${rate} %`],
    ['Points', number.format(me.points)],
    ['Meilleure série', number.format(me.bestStreak)],
  ];
  $('me-stats').replaceChildren(
    ...stats.map(([label, value]) => {
      const cell = el('div', 'me-card__stat');
      cell.append(el('dt', null, label), el('dd', null, value));
      return cell;
    }),
  );
}

async function load() {
  $('ranking').setAttribute('aria-busy', 'true');
  try {
    const res = await fetch(`/api/classement?par=${by}`);
    const data = await res.json();
    renderTotals(data.totals);
    renderRanking(data.lines);
  } catch {
    $('ranking').replaceChildren();
    $('ranking-empty').hidden = false;
    $('ranking-empty').textContent =
      'Impossible de charger le classement. Réessaie dans un instant.';
  }
  renderMe();
}

for (const button of document.querySelectorAll('[data-by]')) {
  button.setAttribute('aria-pressed', String(button.dataset.by === by));
  button.addEventListener('click', () => {
    if (button.dataset.by === by) return;
    by = button.dataset.by;
    for (const b of document.querySelectorAll('[data-by]')) {
      b.setAttribute('aria-pressed', String(b === button));
    }
    history.replaceState(null, '', by === 'victoires' ? '/classement' : `/classement?par=${by}`);
    void load();
  });
}

async function loadMe() {
  const player = loadPlayerId();
  if (!player) return;
  try {
    const res = await fetch('/api/classement/moi', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ player }),
    });
    me = (await res.json()).me ?? null;
  } catch {
    me = null;
  }
}

await loadMe();
void load();
