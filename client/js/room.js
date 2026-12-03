import { avatarElement, mountAvatarPicker } from './avatar.js';
import { themeColor, themeIcon } from './themes.js';
import { t, translatePage } from './i18n.js';
import { setupTextSize } from './textsize.js';
import { setupSoundButton, sound } from './sound.js';
import { connect, request } from './net.js';
import {
  loadPlayerId,
  loadProfile,
  loadSeen,
  loadToken,
  rememberSeen,
  saveProfile,
  saveToken,
} from './profile.js';

const $ = (id) => document.getElementById(id);
const code = location.pathname.split('/')[2]?.toUpperCase() ?? '';
const statusBox = $('status');
const errorBox = $('error');

translatePage();
setupTextSize(document.getElementById('text-size'));
setupSoundButton($('sound'));
$('room-code').textContent = code;
$('ticket-code').textContent = code;
document.title = `${code} · Caboche`;

let socket = null;
let myId = null;
let left = false;
let snapshot = null;
let catalog = { total: 0, themes: {} };
let game = null;
let clockOffset = 0;
let phaseTotal = 1;
let phaseKey = '';
let myFound = false;
let triesLeft = 5;

const ROUNDS = [5, 10, 15, 20, 30];
const TIMES = [10, 15, 20, 30];
const DIFFICULTIES = ['melange', 'facile', 'normal', 'corse'];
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
  'wr308d',
];
const isHost = () => snapshot && snapshot.hostId === myId;

function setStatus(key) {
  statusBox.textContent = key ? t(key) : '';
}

function fail(key) {
  errorBox.textContent = t(`error.${key}`);
  $('lobby').hidden = true;
  $('chat').hidden = true;
  $('back-home').hidden = false;
}

function renderPlayers(next) {
  if (snapshot && next.players.length > snapshot.players.length) sound.join();
  snapshot = next;
  const list = $('players');
  list.replaceChildren();
  for (const player of snapshot.players) {
    const item = document.createElement('li');
    item.className = 'player';
    if (!player.connected) item.classList.add('player--away');
    item.append(avatarElement(player.avatar));
    const name = document.createElement('span');
    name.className = 'player__name';
    name.textContent = player.nickname;
    item.append(name);
    const tags = [];
    if (player.id === myId) tags.push(t('room.you'));
    if (player.isHost) tags.push(t('room.host'));
    if (!player.connected) tags.push(t('room.disconnected'));
    if (player.muted) tags.push(t('chat.mutedTag'));
    if (tags.length) {
      const tag = document.createElement('span');
      tag.className = 'player__tags';
      tag.textContent = tags.join(' · ');
      item.append(tag);
    }
    if (isHost() && player.id !== myId) item.append(muteButton(player), kickButton(player));
    list.append(item);
  }
  $('player-count').textContent = `${snapshot.players.length}/${snapshot.maxPlayers}`;
  renderSettings();
  renderChatState();
  if (game) syncHostEnd();
  if (!snapshot.playing && !$('game').hidden) showLobby();
}

/** Sortir un joueur se fait en deux appuis, pour qu'un clic de travers ne vire personne. */
function kickButton(player) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'player__kick';
  button.textContent = t('room.kick');
  button.setAttribute('aria-label', t('room.kickLabel', { name: player.nickname }));
  let armed = null;
  button.addEventListener('click', async () => {
    if (!armed) {
      button.textContent = t('room.kickConfirm');
      button.classList.add('player__kick--armed');
      armed = setTimeout(() => {
        armed = null;
        button.textContent = t('room.kick');
        button.classList.remove('player__kick--armed');
      }, 3000);
      return;
    }
    clearTimeout(armed);
    button.disabled = true;
    const response = await request(socket, 'room:kick', { id: player.id });
    if (!response.ok) errorBox.textContent = t(`error.${response.error}`);
  });
  if (!player.connected) button.classList.add('player__kick--away');
  return button;
}

/** Couper le chat d'un joueur, ou le lui rendre. */
function muteButton(player) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'player__kick player__mute';
  button.textContent = t(player.muted ? 'chat.unmute' : 'chat.mute');
  const label = t(player.muted ? 'chat.unmuteLabel' : 'chat.muteLabel', {
    name: player.nickname,
  });
  button.setAttribute('aria-label', label);
  button.title = label;
  button.addEventListener('click', () => setMuted(player.id, !player.muted));
  return button;
}

async function setMuted(id, muted) {
  const response = await request(socket, 'room:mute', { id, muted });
  if (!response.ok) errorBox.textContent = t(`error.${response.error}`);
}

function showLobby() {
  game = null;
  $('game').hidden = true;
  $('lobby').hidden = false;
  $('page').classList.remove('page--playing');
  placeChat();
}

function showGame() {
  $('lobby').hidden = true;
  $('game').hidden = false;
  $('page').classList.add('page--playing');
  placeChat();
}

/* ---------- Chat ---------- */

/**
 * Un seul chat, déplacé entre le salon d'attente et la partie :
 * le message en cours de frappe et le fil restent en place.
 */
function placeChat() {
  const chat = $('chat');
  chat.hidden = false;
  const inGame = !$('game').hidden;
  const target = inGame ? $('game') : $('lobby');
  if (chat.parentElement === target) return;
  if (inGame) target.append(chat);
  else target.querySelector('.panel').after(chat);
  scrollChat(true);
}

let chatMessages = [];

function scrollChat(force = false) {
  const log = $('chat-log');
  const nearBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 60;
  if (force || nearBottom) log.scrollTop = log.scrollHeight;
}

function chatLine(message) {
  const item = el('li', 'chat__msg');
  if (message.from === myId) item.classList.add('chat__msg--me');
  const avatar = avatarElement(message.avatar);
  avatar.classList.add('chat__avatar');
  item.append(avatar);
  const body = el('p', 'chat__body');
  body.append(el('strong', 'chat__name', message.nickname), el('span', 'chat__text', message.text));
  item.append(body);
  const author = snapshot?.players.find((p) => p.id === message.from);
  if (isHost() && author && author.id !== myId && !author.muted) {
    const mute = el('button', 'chat__mute', t('chat.mute'));
    mute.type = 'button';
    mute.setAttribute('aria-label', t('chat.muteLabel', { name: author.nickname }));
    mute.title = t('chat.muteLabel', { name: author.nickname });
    mute.addEventListener('click', () => setMuted(author.id, true));
    item.append(mute);
  }
  return item;
}

function renderChat() {
  const log = $('chat-log');
  if (chatMessages.length === 0) {
    log.replaceChildren(el('li', 'chat__empty', t('chat.empty')));
    return;
  }
  log.replaceChildren(...chatMessages.map(chatLine));
  scrollChat(true);
}

function addChatMessage(message) {
  chatMessages = [...chatMessages, message].slice(-50);
  const log = $('chat-log');
  log.querySelector('.chat__empty')?.remove();
  const nearBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 60;
  log.append(chatLine(message));
  while (log.children.length > 50) log.firstElementChild?.remove();
  if (nearBottom || message.from === myId) log.scrollTop = log.scrollHeight;
}

/** Champ du chat bloqué si l'hôte l'a coupé ; boutons « Couper » à jour pour l'hôte. */
function renderChatState() {
  const me = snapshot?.players.find((p) => p.id === myId);
  const muted = Boolean(me?.muted);
  $('chat-input').disabled = muted;
  $('chat-form').querySelector('button').disabled = muted;
  if (muted) $('chat-note').textContent = t('error.muted');
  else if ($('chat-note').textContent === t('error.muted')) $('chat-note').textContent = '';
  // Les boutons « Couper » dépendent de l'hôte et des joueurs muets : on ne redessine que si ça change.
  const key = `${isHost()}|${snapshot?.players.map((p) => `${p.id}:${p.muted}`).join(',')}`;
  if (myId && key !== chatKey) {
    chatKey = key;
    renderChat();
  }
}

let chatKey = '';

let chatNoteTimer = null;
$('chat-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const input = $('chat-input');
  const text = input.value.trim();
  if (!text || !socket) return;
  const response = await request(socket, 'chat:send', { text });
  const note = $('chat-note');
  clearTimeout(chatNoteTimer);
  if (!response.ok) {
    note.textContent = t(`error.${response.error}`);
    chatNoteTimer = setTimeout(() => {
      if (note.textContent !== t('error.muted')) note.textContent = '';
    }, 4000);
    return;
  }
  note.textContent = '';
  input.value = '';
});

/* ---------- Réglages ---------- */

/** Un groupe de boutons radio dessinés en cases : un appui suffit, au doigt comme au clavier. */
function fillChoices(box, values, label) {
  if (box.childElementCount) return;
  for (const value of values) {
    const item = document.createElement('label');
    item.className = 'seg__option';
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = box.id;
    input.value = String(value);
    input.className = 'sr-only';
    const face = document.createElement('span');
    face.textContent = label(value);
    item.append(input, face);
    box.append(item);
  }
}

function setChoice(box, value, disabled) {
  for (const input of box.querySelectorAll('input')) {
    input.checked = input.value === String(value);
    input.disabled = disabled;
  }
}

function renderSettings() {
  if (!snapshot) return;
  const host = isHost();
  const s = draft ?? snapshot.settings;
  fillChoices($('set-rounds'), ROUNDS, (n) => String(n));
  fillChoices($('set-time'), TIMES, (n) => t('settings.seconds', { n }));
  fillChoices($('set-difficulty'), DIFFICULTIES, (d) => t(`difficulty.${d}`));
  setChoice($('set-rounds'), s.rounds, !host);
  setChoice($('set-time'), s.timeSec, !host);
  setChoice($('set-difficulty'), s.difficulty, !host);
  $('set-public').checked = Boolean(snapshot.isPublic);
  $('set-public').disabled = !host;
  $('public-hint').textContent = t(host ? 'room.public.hint' : 'room.public.hintGuest');

  const box = $('themes');
  box.replaceChildren();
  const all = s.themes.length === 0;
  const chip = (key, label, pressed, count) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip';
    b.dataset.theme = key;
    b.setAttribute('aria-pressed', String(pressed));
    b.disabled = !host;
    if (key) {
      b.style.setProperty('--famille', themeColor(key));
      b.append(themeIcon(key, 'glyph chip__glyph'));
    }
    b.append(document.createTextNode(label));
    if (count !== undefined) {
      const c = document.createElement('span');
      c.className = 'chip__count';
      c.textContent = String(count);
      b.append(c);
    }
    box.append(b);
  };
  chip('', t('settings.allThemes'), all, catalog.total);
  for (const theme of THEMES) {
    if (!catalog.themes[theme]) continue;
    chip(theme, t(`theme.${theme}`), s.themes.includes(theme), catalog.themes[theme]);
  }
  const size = all
    ? catalog.total
    : s.themes.reduce((sum, th) => sum + (catalog.themes[th] ?? 0), 0);
  $('bank-size').textContent = t('settings.bank', { n: size });
  $('start').hidden = !host;
  $('lobby-hint').textContent = t(host ? 'room.waiting' : 'room.waitingGuest');
}

// Réglages en cours d'envoi : deux changements rapides ne doivent pas s'écraser.
let draft = null;
let pending = 0;

async function pushSettings(change) {
  if (!isHost()) return;
  draft = { ...(draft ?? snapshot.settings), ...change };
  pending++;
  const response = await request(socket, 'game:settings', draft);
  pending--;
  if (pending === 0) draft = null;
  if (!response.ok) errorBox.textContent = t(`error.${response.error}`);
}

$('set-public').addEventListener('change', async (e) => {
  if (!isHost()) return;
  const response = await request(socket, 'room:visibility', { isPublic: e.target.checked });
  if (!response.ok) {
    errorBox.textContent = t(`error.${response.error}`);
    e.target.checked = Boolean(snapshot?.isPublic);
  }
});

$('set-rounds').addEventListener('change', (e) => pushSettings({ rounds: Number(e.target.value) }));
$('set-time').addEventListener('change', (e) => pushSettings({ timeSec: Number(e.target.value) }));
$('set-difficulty').addEventListener('change', (e) => pushSettings({ difficulty: e.target.value }));
$('themes').addEventListener('click', (e) => {
  const button = e.target.closest('.chip');
  if (!button || !snapshot) return;
  const theme = button.dataset.theme;
  if (!theme) return void pushSettings({ themes: [] });
  const current = new Set((draft ?? snapshot.settings).themes);
  if (current.has(theme)) current.delete(theme);
  else current.add(theme);
  // Tout cocher revient à « tous les thèmes ».
  const available = THEMES.filter((th) => catalog.themes[th] && th !== 'wr308d');
  const themes = !current.has('wr308d') && current.size === available.length ? [] : [...current];
  pushSettings({ themes });
});

$('settings').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!isHost()) return;
  $('start').disabled = true;
  $('start').textContent = t('game.starting');
  const response = await request(socket, 'game:start', {});
  $('start').disabled = false;
  $('start').textContent = t('game.start');
  if (!response.ok) errorBox.textContent = t(`error.${response.error}`);
  else errorBox.textContent = '';
});

/* ---------- Partie ---------- */

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

const rankLabel = (n) => (n === 1 ? t('game.rank1') : t('game.rankN', { n }));
const seconds = (ms) => (ms / 1000).toFixed(1).replace('.', ',');

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
/** Scores affichés à l'écran, pour les faire défiler jusqu'à la nouvelle valeur. */
const shownScores = new Map();

/** Fait défiler un score de l'ancienne valeur à la nouvelle. */
function rollScore(node, from, to) {
  if (from === to || reduceMotion.matches) {
    node.textContent = String(to);
    return;
  }
  const start = window.performance.now();
  const step = (now) => {
    const k = Math.min(1, (now - start) / 700);
    const eased = 1 - (1 - k) ** 3;
    node.textContent = String(Math.round(from + (to - from) * eased));
    if (k < 1 && node.isConnected) requestAnimationFrame(step);
  };
  node.textContent = String(from);
  requestAnimationFrame(step);
}

function renderBoard() {
  const list = $('board');
  // Positions avant le nouveau tri, pour faire glisser les lignes qui changent de place.
  const before = new Map();
  for (const item of list.children) before.set(item.dataset.id, item.getBoundingClientRect());
  list.replaceChildren();
  const found = new Map(game.found.map((f) => [f.id, f.rank]));
  const guesses = new Map((game.guesses ?? []).map((g) => [g.id, g]));
  for (const line of game.leaderboard) {
    const item = el('li', 'board__line');
    item.dataset.id = line.id;
    if (line.id === myId) item.classList.add('board__line--me');
    if (!line.connected) item.classList.add('board__line--away');
    item.append(el('span', 'board__rank', String(line.rank)));
    const pawn = el('span', 'board__pawn');
    pawn.append(avatarElement(line.avatar));
    item.append(pawn);
    const who = el('span', 'board__who');
    who.append(el('span', 'board__name', line.nickname));
    const guess = guesses.get(line.id);
    if (guess && !(game.phase === 'question' && found.has(line.id))) who.append(guessBubble(guess));
    item.append(who);
    if (found.has(line.id)) {
      const mark = el('span', 'board__found');
      mark.append(el('span', 'board__tick', '✓'));
      mark.append(el('span', 'sr-only', t('game.found')));
      mark.append(el('span', null, rankLabel(found.get(line.id))));
      who.append(mark);
      item.classList.add('board__line--found');
    }
    const score = el('span', 'board__score');
    const old = shownScores.get(line.id) ?? line.score;
    rollScore(score, old, line.score);
    if (line.score > old) {
      item.append(el('span', 'board__gain', `+${line.score - old}`));
      item.classList.add('board__line--up');
    }
    shownScores.set(line.id, line.score);
    item.append(score);
    list.append(item);
  }
  if (reduceMotion.matches) return;
  for (const item of list.children) {
    const prev = before.get(item.dataset.id);
    if (!prev) continue;
    const next = item.getBoundingClientRect();
    const dx = prev.left - next.left;
    const dy = prev.top - next.top;
    if (!dx && !dy) continue;
    item.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'translate(0, 0)' }], {
      duration: 450,
      easing: 'cubic-bezier(0.3, 0.7, 0.3, 1.1)',
    });
  }
}

function avatarOf(id) {
  return game.leaderboard.find((l) => l.id === id)?.avatar;
}

/** Dernière réponse d'un joueur, sous son nom. Rejoue une petite animation quand elle change. */
function guessBubble(guess) {
  const bubble = el('span', `guess guess--${guess.verdict}`);
  if (guess.text !== null) bubble.textContent = guess.text;
  else if (guess.verdict === 'close') bubble.textContent = t('game.guessClose');
  else if (guess.verdict === 'correct') bubble.textContent = t('game.guessFound');
  else {
    bubble.textContent = t('game.guessHidden');
    bubble.classList.add('guess--hidden');
  }
  if (newGuesses.has(`${guess.id}:${guess.at}`)) bubble.classList.add('guess--new');
  return bubble;
}

/** Essais déjà affichés pendant cette phase, et ceux qui viennent d'arriver. */
const shownGuesses = new Set();
let newGuesses = new Set();

function trackGuesses() {
  newGuesses = new Set();
  for (const g of game.guesses ?? []) {
    const key = `${g.id}:${g.at}`;
    if (shownGuesses.has(key)) continue;
    shownGuesses.add(key);
    newGuesses.add(key);
  }
}

/** Sur téléphone, le classement est sous la carte : les derniers essais des autres défilent ici. */
function renderTicker() {
  const ticker = $('ticker');
  if (game.phase !== 'question') return void ticker.replaceChildren();
  const recent = (game.guesses ?? [])
    .filter((g) => g.id !== myId && g.verdict !== 'correct')
    .sort((a, b) => b.at - a.at)
    .slice(0, 3);
  ticker.replaceChildren(
    ...recent.map((g) => {
      const item = el('li', 'ticker__item');
      item.append(el('strong', null, nameOf(g.id)), document.createTextNode(' '));
      item.append(guessBubble(g));
      return item;
    }),
  );
}

function nameOf(id) {
  return game.leaderboard.find((l) => l.id === id)?.nickname ?? '?';
}

function renderStage(fresh) {
  const stage = $('stage');
  const form = $('answer-form');
  syncHostEnd();
  stage.className = `stage stage--${game.phase}`;
  if (game.phase !== 'question') $('stamp').hidden = true;
  const card = $('card');
  const face = { question: 'paper', reveal: 'back', countdown: 'paper' }[game.phase] ?? 'table';
  card.className = `card card--${face}`;
  if (fresh && game.phase === 'reveal') {
    card.classList.remove('card--flip');
    void card.offsetWidth;
    card.classList.add('card--flip');
  }
  $('round').textContent = game.round
    ? t('game.round', { n: game.round, total: game.rounds })
    : t('game.getReady');
  const theme = game.question?.theme;
  if (theme) card.style.setProperty('--famille', themeColor(theme));
  else card.style.removeProperty('--famille');
  card.classList.toggle('card--famille', Boolean(theme));
  if (theme) {
    $('theme-tag').replaceChildren(themeIcon(theme), document.createTextNode(t(`theme.${theme}`)));
  } else {
    $('theme-tag').replaceChildren();
  }
  $('theme-tag').hidden = !theme;
  $('round').textContent = game.round ? `${game.round}/${game.rounds}` : '';
  $('round').setAttribute(
    'aria-label',
    game.round ? t('game.round', { n: game.round, total: game.rounds }) : '',
  );

  if (game.phase === 'countdown') {
    form.hidden = true;
    stage.replaceChildren(el('p', 'stage__big', t('game.getReady')), el('p', 'stage__count', ''));
    return;
  }

  if (game.phase === 'question') {
    if (fresh) {
      const parts = [];
      if (game.question.image) {
        const img = el('img', 'card__img');
        img.src = game.question.image.url;
        img.alt = game.question.image.alt;
        img.decoding = 'async';
        parts.push(img);
      }
      parts.push(el('p', 'question', game.question.prompt));
      stage.replaceChildren(...parts);
      $('stamp').hidden = !myFound;
      $('feedback').textContent = '';
      $('feedback').className = 'feedback';
      $('answer').value = '';
    }
    form.hidden = myFound || triesLeft <= 0;
    // Ne pas voler le clavier à quelqu'un qui écrit dans le chat.
    if (fresh && !form.hidden && document.activeElement !== $('chat-input'))
      $('answer').focus({ preventScroll: true });
    return;
  }

  form.hidden = true;
  if (!fresh) return;

  if (game.phase === 'reveal') {
    sound.flip();
    const box = el('div', 'reveal');
    box.append(el('p', 'reveal__question', game.question.prompt));
    box.append(el('p', 'reveal__label', t('game.answerWas')));
    box.append(answerLine(game.reveal.answer));
    if (game.reveal.fact) box.append(el('p', 'reveal__fact', game.reveal.fact));
    if (game.question.image) {
      const img = el('img', 'reveal__img');
      img.src = game.question.image.url;
      img.alt = '';
      box.prepend(img);
    }
    const results = el('ol', 'reveal__results');
    if (game.reveal.results.length === 0) results.append(el('li', null, t('game.nobody')));
    for (const r of game.reveal.results) {
      const li = el('li');
      li.append(el('span', 'reveal__rank', rankLabel(r.rank)));
      const avatar = avatarOf(r.id);
      if (avatar) li.append(avatarElement(avatar));
      li.append(el('span', 'reveal__who', nameOf(r.id)));
      li.append(el('span', 'reveal__time', t('game.foundIn', { s: seconds(r.ms) })));
      li.append(el('span', 'reveal__gain', `+${r.gain}`));
      results.append(li);
    }
    box.append(results);
    if (game.reveal.credit) box.append(el('p', 'reveal__credit', game.reveal.credit));
    stage.replaceChildren(box);
    $('feedback').textContent = '';
    $('feedback').className = 'feedback';
    return;
  }

  if (game.phase === 'podium') {
    $('theme-tag').textContent = t('game.podium');
    $('theme-tag').hidden = false;
    $('round').textContent = '';
    const stats = el('dl', 'stats');
    const add = (key, value) => {
      if (!value) return;
      stats.append(el('dt', null, t(`stats.${key}`)), el('dd', null, value));
    };
    const st = game.stats ?? {};
    if (st.fastest) {
      add(
        'fastest',
        t('stats.fastestValue', { name: st.fastest.nickname, s: seconds(st.fastest.value) }),
      );
    }
    if (st.streak && st.streak.value > 1) {
      add('streak', t('stats.streakValue', { name: st.streak.nickname, n: st.streak.value }));
    }
    if (st.stubborn) {
      add(
        'stubborn',
        t(st.stubborn.value > 1 ? 'stats.stubbornValue' : 'stats.stubbornValueOne', {
          name: st.stubborn.nickname,
          n: st.stubborn.value,
        }),
      );
    }
    if (st.theme) {
      add(
        'theme',
        t('stats.themeValue', { name: st.theme.nickname, theme: t(`theme.${st.theme.theme}`) }),
      );
    }
    const suggest = el('p', 'podium__suggest');
    const link = el('a', null, 'Proposer une question pour la prochaine partie');
    link.href = '/proposer';
    link.target = '_blank';
    suggest.append(link);
    sound.drumroll();
    setTimeout(() => sound.fanfare(true), 1900);
    stage.replaceChildren(miniPodium(true), stats, suggest);
    $('feedback').className = 'feedback';
    syncHostEnd();
  }
}

/**
 * Boutons de l'hôte au podium (Rejouer, Retour au salon). Recalculés à chaque état reçu
 * et à chaque changement de joueurs : un état arrivé pendant le podium (un joueur qui part,
 * un nouvel hôte) ne doit jamais les faire disparaître.
 */
function syncHostEnd() {
  const podium = game?.phase === 'podium';
  $('host-end').hidden = !(podium && isHost());
  if (podium) $('feedback').textContent = isHost() ? '' : t('game.waitHost');
}

/** Trois marches : 2e à gauche, 1er au centre, 3e à droite. */
function miniPodium(final = false) {
  const wrap = el('div', final ? 'podium podium--final' : 'podium');
  if (final) wrap.append(el('div', 'podium__lights'));
  const top = game.leaderboard.slice(0, 3);
  const order = [top[1], top[0], top[2]];
  // Les marches montent l'une après l'autre : 3e, puis 2e, puis roulement et 1er.
  const delays = { 3: 300, 2: 900, 1: 1900 };
  order.forEach((line, i) => {
    const slot = [2, 1, 3][i];
    const step = el('div', `podium__step podium__step--${slot}`);
    if (line) {
      if (final && slot === 1) step.append(el('span', 'podium__rays'));
      if (final && line.rank === 1) step.append(el('span', 'podium__crown'));
      const pawn = el('span', 'podium__pawn');
      pawn.append(avatarElement(line.avatar));
      step.append(pawn);
      const tag = el('span', 'podium__tag');
      tag.append(el('span', 'podium__name', line.nickname));
      const score = el('span', 'podium__score');
      tag.append(score);
      step.append(tag);
      step.append(el('span', 'podium__place', String(line.rank)));
      const points = (n) => t('game.points', { n });
      if (final && !reduceMotion.matches) {
        score.textContent = points(0);
        setTimeout(() => rollPoints(score, line.score, points), delays[slot]);
      } else {
        score.textContent = points(line.score);
      }
    }
    wrap.append(step);
  });
  if (final) wrap.append(confetti(true));
  return wrap;
}

/** Les points du podium qui grimpent de zéro à leur valeur. */
function rollPoints(node, to, format) {
  const start = window.performance.now();
  const step = (now) => {
    const k = Math.min(1, (now - start) / 900);
    node.textContent = format(Math.round(to * (1 - (1 - k) ** 3)));
    if (k < 1 && node.isConnected) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/** Une pluie de confettis aux couleurs des pions, coupée si le mouvement est réduit. */
function confetti(big = false) {
  const box = el('div', 'confetti');
  box.setAttribute('aria-hidden', 'true');
  const colors = ['braise', 'moutarde', 'menthe', 'lagon', 'prune', 'craie'];
  const count = big ? 90 : 48;
  for (let i = 0; i < count; i++) {
    const bit = el('span', `confetti__bit avatar--${colors[i % colors.length]}`);
    bit.style.setProperty('--x', `${(i * 37) % 100}%`);
    bit.style.setProperty('--delay', `${((i * 13) % 30) / 20}s`);
    bit.style.setProperty('--drift', `${((i * 29) % 120) - 60}px`);
    bit.style.setProperty('--turn', `${(i * 47) % 360}deg`);
    if (i % 3 === 0) bit.classList.add('confetti__bit--rond');
    box.append(bit);
  }
  return box;
}

function onGameState(state) {
  if (!state) return;
  const key = `${state.phase}:${state.round}`;
  const fresh = key !== phaseKey;
  if (fresh && state.phase === 'question') {
    myFound = false;
    triesLeft = 5;
    if (state.question?.id) rememberSeen(state.question.id);
    sound.deal();
  }
  if (fresh && state.phase === 'countdown') {
    // Nouvelle partie : les scores repartent de zéro, sans défiler à l'envers.
    shownScores.clear();
  }
  if (!fresh && state.phase === 'question' && game) {
    const others = state.found.filter((f) => f.id !== myId).length;
    if (others > game.found.filter((f) => f.id !== myId).length) sound.other();
  }
  phaseKey = key;
  game = state;
  clockOffset = state.now - Date.now();
  if (fresh) phaseTotal = state.endsAt ? Math.max(1, state.endsAt - state.now) : 1;
  if (state.phase === 'question') phaseTotal = state.durationMs;
  if (fresh) shownGuesses.clear();
  trackGuesses();
  showGame();
  renderBoard();
  renderTicker();
  renderStage(fresh);
}

let lastSecond = -1;

function tick() {
  requestAnimationFrame(tick);
  if (!game) return;
  const bar = $('timer-bar');
  const fuse = bar.closest('.fuse');
  fuse.hidden = !(game.phase === 'question' || game.phase === 'countdown');
  const num = $('timer-num');
  if (!game.endsAt) {
    bar.style.width = '0%';
    num.textContent = '';
    return;
  }
  const left = Math.max(0, game.endsAt - (Date.now() + clockOffset));
  bar.style.width = `${Math.min(1, left / phaseTotal) * 100}%`;
  const late = game.phase === 'question' && left < 5000;
  bar.classList.toggle('fuse__bar--late', late);
  const secs = Math.ceil(left / 1000);
  if (secs !== lastSecond) {
    lastSecond = secs;
    if (game.phase === 'countdown' && secs > 0) sound.tick(true);
    if (game.phase === 'question' && secs > 0 && secs <= 5) sound.tick(secs <= 3);
  }
  num.textContent = game.phase === 'question' ? String(secs) : '';
  num.classList.toggle('fuse__num--late', late);
  if (game.phase === 'countdown') {
    const count = $('stage').querySelector('.stage__count');
    if (count) count.textContent = String(Math.max(1, secs));
  }
}
requestAnimationFrame(tick);

$('answer-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const input = $('answer');
  const text = input.value.trim();
  if (!text || !game || game.phase !== 'question') return;
  const feedback = $('feedback');
  const response = await request(socket, 'game:answer', { text });
  if (!response.ok) {
    const map = {
      too_fast: 'game.tooFast',
      no_tries_left: 'game.noTries',
      already_found: 'game.alreadyFound',
    };
    feedback.textContent = t(map[response.error] ?? `error.${response.error}`);
    feedback.className = 'feedback';
    if (response.error === 'no_tries_left') $('answer-form').hidden = true;
    return;
  }
  if (response.result === 'correct') {
    myFound = true;
    $('answer-form').hidden = true;
    sound.found();
    showStamp(response.gain, response.rank);
    feedback.textContent = t('game.correct', {
      gain: response.gain,
      rank: rankLabel(response.rank),
    });
    feedback.className = 'feedback feedback--good';
    return;
  }
  triesLeft = response.triesLeft;
  if (response.result === 'close') sound.close();
  else sound.wrong();
  input.value = '';
  input.focus();
  if (triesLeft <= 0) {
    $('answer-form').hidden = true;
    feedback.textContent = t('game.wrongLast');
  } else {
    const key = response.result === 'close' ? 'game.close' : 'game.wrong';
    feedback.textContent = t(triesLeft === 1 ? `${key}One` : key, { n: triesLeft });
  }
  feedback.className = `feedback feedback--${response.result}`;
  feedback.classList.remove('shake');
  void feedback.offsetWidth;
  feedback.classList.add('shake');
});

/** Le tampon posé sur la carte quand on trouve. */
function showStamp(gain, rank) {
  // La réponse peut arriver juste après la révélation : le tampon n'a alors plus sa place.
  if (!game || game.phase !== 'question') return;
  const stamp = $('stamp');
  stamp.replaceChildren(el('span', 'stamp__word', t('game.stamp')));
  if (gain !== undefined) {
    stamp.append(el('span', 'stamp__gain', t('game.stampGain', { gain, rank: rankLabel(rank) })));
  }
  stamp.hidden = false;
}

$('replay').addEventListener('click', async () => {
  const response = await request(socket, 'game:restart', {});
  if (!response.ok) errorBox.textContent = t(`error.${response.error}`);
});

$('back-lobby').addEventListener('click', async () => {
  const response = await request(socket, 'game:lobby', {});
  if (!response.ok) errorBox.textContent = t(`error.${response.error}`);
});

let currentProfile = null;

async function join(profile) {
  currentProfile = profile;
  if (myId) setLink('back');
  else setStatus('room.connecting');
  const response = await request(socket, 'room:join', {
    code,
    nickname: profile.nickname,
    avatar: profile.avatar,
    seen: loadSeen(),
    ...(playerId ? { player: playerId } : {}),
    ...(loadToken(code) ? { token: loadToken(code) } : {}),
  });
  if (!response.ok) {
    setStatus('');
    if (response.error === 'nickname_length' || response.error === 'nickname_chars') {
      errorBox.textContent = t(`error.${response.error}`);
      askNickname(profile);
      return;
    }
    if (response.error === 'network' && myId && !left) {
      // Reconnexion qui n'aboutit pas : on réessaie au lieu de lâcher la partie.
      clearTimeout(resyncTimer);
      resyncTimer = setTimeout(reconnect, 1500);
      return;
    }
    if (response.error !== 'network' && response.error !== 'too_many_attempts')
      saveToken(code, null);
    setLink('ok');
    fail(response.error);
    return;
  }
  const back = myId !== null;
  myId = response.you;
  saveToken(code, response.token);
  errorBox.textContent = '';
  setStatus(back ? 'room.back' : '');
  if (back) clearStatusLater('room.back');
  $('enter-form').hidden = true;
  if (response.catalog) catalog = response.catalog;
  phaseKey = '';
  applySync(response);
  setLink('ok');
}

/** Remet l'écran d'aplomb avec l'état complet envoyé par le serveur. */
function applySync(response) {
  lastHeard = Date.now();
  chatMessages = response.chat ?? [];
  chatKey = '';
  if (!response.game || $('game').hidden) $('lobby').hidden = false;
  placeChat();
  renderPlayers(response.snapshot);
  if (response.game) {
    onGameState(response.game);
    if (response.me) {
      myFound = response.me.found;
      triesLeft = response.me.triesLeft;
      if (myFound && response.game.phase === 'question') showStamp();
      $('answer-form').hidden = response.game.phase !== 'question' || myFound || triesLeft <= 0;
    }
  } else if (!$('game').hidden) {
    showLobby();
  }
}

/* ---------- Connexion ---------- */

/**
 * Bandeau posé sur la carte quand la connexion lâche : sans lui, l'écran restait figé sur
 * la dernière carte reçue pendant que les autres continuaient, sans rien dire.
 * `lost` : plus de nouvelles du serveur. `back` : reconnecté, on récupère la partie.
 */
function setLink(state) {
  linkState = state;
  const box = $('link-lost');
  if (!box) return;
  box.hidden = state === 'ok';
  box.dataset.state = state;
  $('link-lost-text').textContent = t(state === 'back' ? 'room.linkBack' : 'room.linkLost');
  // Au salon d'attente, pas de carte : la ligne d'état suffit.
  if (state !== 'ok' && $('game').hidden) setStatus('room.reconnecting');
  else if (statusBox.textContent === t('room.reconnecting')) setStatus('');
}

let linkState = 'ok';
/** Dernier message reçu du serveur (heure locale). */
let lastHeard = Date.now();
let syncing = false;
let resyncTimer = null;

/** Repart d'une connexion neuve : le serveur nous rassoit à notre place avec l'état à jour. */
function reconnect() {
  if (!socket || left) return;
  setLink('lost');
  socket.disconnect();
  socket.connect();
}

/**
 * Redemande l'état complet. Sans réponse rapide, la connexion est morte sans l'avoir dit
 * (wifi qui saute, ordinateur sorti de veille) : on en ouvre une neuve.
 */
async function resync() {
  if (!socket || left || !myId || syncing) return;
  if (!socket.connected) {
    setLink('lost');
    socket.connect();
    return;
  }
  syncing = true;
  const response = await request(socket, 'room:sync', {}, 3000);
  syncing = false;
  if (left) return;
  if (response.ok) {
    applySync(response);
    setLink('ok');
    return;
  }
  if (response.error === 'network') reconnect();
  else void join(currentProfile);
}

/** L'état de la partie devait changer depuis un moment et rien n'est arrivé. */
function looksStuck() {
  if (!game || !game.endsAt || game.phase === 'podium') return false;
  return Date.now() + clockOffset > game.endsAt + STALE_MS;
}

const STALE_MS = 3500;

setInterval(() => {
  if (!socket || left || !myId) return;
  if (linkState === 'ok' && socket.connected && looksStuck()) void resync();
}, 1000);

function checkOnReturn() {
  if (document.visibilityState !== 'visible' || !socket || left || !myId) return;
  // Onglet resté en arrière-plan : les minuteurs du navigateur ont pu dormir, on vérifie.
  if (!socket.connected || looksStuck() || Date.now() - lastHeard > 4000) void resync();
}
document.addEventListener('visibilitychange', checkOnReturn);
window.addEventListener('pageshow', checkOnReturn);
window.addEventListener('focus', checkOnReturn);
window.addEventListener('online', () => {
  if (socket && !left && !socket.connected) {
    setLink('lost');
    socket.connect();
  }
});
window.addEventListener('offline', () => {
  if (socket && !left && myId) setLink('lost');
});

/** Efface un message d'état passager s'il est toujours affiché. */
function clearStatusLater(key, ms = 4000) {
  setTimeout(() => {
    if (statusBox.textContent === t(key)) setStatus('');
  }, ms);
}

function start(profile) {
  socket = connect();
  socket.on('room:state', renderPlayers);
  socket.on('game:state', onGameState);
  socket.on('chat:message', addChatMessage);
  socket.on('room:kicked', () => {
    left = true;
    saveToken(code, null);
    socket.disconnect();
    $('game').hidden = true;
    $('chat').hidden = true;
    fail('kicked');
  });
  socket.onAny(() => (lastHeard = Date.now()));
  socket.on('connect', () => void join(currentProfile ?? profile));
  socket.on('disconnect', (reason) => {
    if (left) return;
    // Coupure voulue par le client (reconnect) : la reconnexion est déjà lancée.
    if (reason === 'io client disconnect') return;
    if (reason === 'io server disconnect') {
      setLink('ok');
      fail('room_not_found');
    } else if (myId) setLink('lost');
    else setStatus('room.reconnecting');
  });
}

function askNickname(profile) {
  const form = $('enter-form');
  $('nickname').value = profile.nickname;
  const readAvatar = mountAvatarPicker($('pawn-picker-room'), profile.avatar);
  form.hidden = false;
  $('nickname').focus();
  form.onsubmit = (event) => {
    event.preventDefault();
    const next = {
      nickname: $('nickname').value.trim().replace(/\s+/g, ' '),
      avatar: readAvatar(),
    };
    saveProfile(next);
    form.hidden = true;
    if (socket) void join(next);
    else start(next);
  };
}

async function copyInvite(button) {
  try {
    await navigator.clipboard.writeText(`${location.origin}/s/${code}`);
    setStatus('room.copied');
    clearStatusLater('room.copied');
    if (button) {
      const label = button.textContent;
      button.textContent = t('room.copiedShort');
      setTimeout(() => (button.textContent = label), 1800);
    }
  } catch {
    setStatus('');
  }
}

$('copy-link').addEventListener('click', () => copyInvite());
$('ticket-copy').addEventListener('click', (e) => copyInvite(e.currentTarget));

$('leave').addEventListener('click', async () => {
  left = true;
  if (socket) await request(socket, 'room:leave', {});
  saveToken(code, null);
  socket?.disconnect();
  location.assign('/');
});

const playerId = loadPlayerId();
const profile = loadProfile();
if (loadToken(code) || profile.nickname) start(profile);
else askNickname(profile);

/**
 * La bonne réponse, avec les ordinaux en exposant : « François Iᵉʳ » se lit bien,
 * alors que « François Ier » ressemble à « ler » dans la police du jeu.
 */
function answerLine(text) {
  const p = el('p', 'reveal__answer');
  let last = 0;
  for (const m of text.matchAll(/(\s[IVXLC]+)(er|re|e)(?=$|[\s,.])/g)) {
    p.append(text.slice(last, m.index) + m[1]);
    const sup = document.createElement('sup');
    sup.textContent = m[2];
    p.append(sup);
    last = (m.index ?? 0) + m[0].length;
  }
  p.append(text.slice(last));
  return p;
}
