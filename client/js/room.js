import { avatarElement, mountAvatarPicker } from './avatar.js';
import { themeColor, themeIcon } from './themes.js';
import { t, translatePage } from './i18n.js';
import { setupTextSize } from './textsize.js';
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
$('room-code').textContent = code;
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
  'monuments',
  'histoire',
  'sciences',
  'cinema',
  'musique',
  'sport',
  'jeux-video',
  'internet',
  'streaming',
  'langue',
  'gastronomie',
  'art',
  'animaux',
  'marques',
  'ardennes',
];
const isHost = () => snapshot && snapshot.hostId === myId;

function setStatus(key) {
  statusBox.textContent = key ? t(key) : '';
}

function fail(key) {
  errorBox.textContent = t(`error.${key}`);
  $('lobby').hidden = true;
  $('back-home').hidden = false;
}

function renderPlayers(next) {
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
    if (tags.length) {
      const tag = document.createElement('span');
      tag.className = 'player__tags';
      tag.textContent = tags.join(' · ');
      item.append(tag);
    }
    if (isHost() && player.id !== myId) item.append(kickButton(player));
    list.append(item);
  }
  $('player-count').textContent = `${snapshot.players.length}/${snapshot.maxPlayers}`;
  renderSettings();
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

function showLobby() {
  game = null;
  $('game').hidden = true;
  $('lobby').hidden = false;
}

function showGame() {
  $('lobby').hidden = true;
  $('game').hidden = false;
}

/* ---------- Réglages ---------- */

function fillSelect(select, values, label) {
  if (select.options.length) return;
  for (const value of values) {
    const option = document.createElement('option');
    option.value = String(value);
    option.textContent = label(value);
    select.append(option);
  }
}

function renderSettings() {
  if (!snapshot) return;
  const host = isHost();
  const s = draft ?? snapshot.settings;
  fillSelect($('set-rounds'), ROUNDS, (n) => String(n));
  fillSelect($('set-time'), TIMES, (n) => t('settings.seconds', { n }));
  fillSelect($('set-difficulty'), DIFFICULTIES, (d) => t(`difficulty.${d}`));
  $('set-rounds').value = String(s.rounds);
  $('set-time').value = String(s.timeSec);
  $('set-difficulty').value = s.difficulty;
  for (const id of ['set-rounds', 'set-time', 'set-difficulty']) $(id).disabled = !host;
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
  const available = THEMES.filter((th) => catalog.themes[th]);
  const themes = current.size === available.length ? [] : [...current];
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

function renderBoard() {
  const list = $('board');
  list.replaceChildren();
  const found = new Map(game.found.map((f) => [f.id, f.rank]));
  for (const line of game.leaderboard) {
    const item = el('li', 'board__line');
    if (line.id === myId) item.classList.add('board__line--me');
    if (!line.connected) item.classList.add('board__line--away');
    item.append(el('span', 'board__rank', String(line.rank)));
    item.append(avatarElement(line.avatar));
    item.append(el('span', 'board__name', line.nickname));
    if (found.has(line.id)) {
      const mark = el('span', 'board__found');
      mark.append(el('span', 'board__tick', '✓'));
      mark.append(el('span', null, `${t('game.found')} ${rankLabel(found.get(line.id))}`));
      item.append(mark);
      item.classList.add('board__line--found');
    }
    item.append(el('span', 'board__score', String(line.score)));
    list.append(item);
  }
}

function nameOf(id) {
  return game.leaderboard.find((l) => l.id === id)?.nickname ?? '?';
}

function renderStage(fresh) {
  const stage = $('stage');
  const form = $('answer-form');
  $('host-end').hidden = true;
  stage.className = `stage stage--${game.phase}`;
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
      $('feedback').textContent = '';
      $('feedback').className = 'feedback';
      $('answer').value = '';
    }
    form.hidden = myFound || triesLeft <= 0;
    if (fresh && !form.hidden) $('answer').focus();
    return;
  }

  form.hidden = true;
  if (!fresh) return;

  if (game.phase === 'reveal') {
    const box = el('div', 'reveal');
    box.append(el('p', 'reveal__question', game.question.prompt));
    box.append(el('p', 'reveal__label', t('game.answerWas')));
    box.append(el('p', 'reveal__answer', game.reveal.answer));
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
      li.append(el('span', 'reveal__who', `${rankLabel(r.rank)} ${nameOf(r.id)}`));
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

  if (game.phase === 'intermission') {
    stage.replaceChildren(el('p', 'stage__big', t('game.intermission')), miniPodium());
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
    stage.replaceChildren(miniPodium(true), stats, suggest);
    $('host-end').hidden = !isHost();
    $('feedback').textContent = isHost() ? '' : t('game.waitHost');
    $('feedback').className = 'feedback';
  }
}

/** Trois marches : 2e à gauche, 1er au centre, 3e à droite. */
function miniPodium(final = false) {
  const wrap = el('div', final ? 'podium podium--final' : 'podium');
  const top = game.leaderboard.slice(0, 3);
  const order = [top[1], top[0], top[2]];
  order.forEach((line, i) => {
    const step = el('div', `podium__step podium__step--${[2, 1, 3][i]}`);
    if (line) {
      if (final && line.rank === 1) step.append(el('span', 'podium__crown'));
      step.append(avatarElement(line.avatar));
      step.append(el('span', 'podium__name', line.nickname));
      step.append(el('span', 'podium__score', t('game.points', { n: line.score })));
      step.append(el('span', 'podium__place', String(line.rank)));
    }
    wrap.append(step);
  });
  if (final) wrap.append(confetti());
  return wrap;
}

/** Une seule pluie de confettis aux couleurs des pions, coupée si le mouvement est réduit. */
function confetti() {
  const box = el('div', 'confetti');
  box.setAttribute('aria-hidden', 'true');
  const colors = ['braise', 'moutarde', 'menthe', 'lagon', 'prune', 'craie'];
  for (let i = 0; i < 48; i++) {
    const bit = el('span', `confetti__bit avatar--${colors[i % colors.length]}`);
    bit.style.setProperty('--x', `${(i * 37) % 100}%`);
    bit.style.setProperty('--delay', `${((i * 13) % 24) / 20}s`);
    bit.style.setProperty('--drift', `${((i * 29) % 80) - 40}px`);
    bit.style.setProperty('--turn', `${(i * 47) % 360}deg`);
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
  }
  phaseKey = key;
  game = state;
  clockOffset = state.now - Date.now();
  if (fresh) phaseTotal = state.endsAt ? Math.max(1, state.endsAt - state.now) : 1;
  if (state.phase === 'question') phaseTotal = state.durationMs;
  showGame();
  renderBoard();
  renderStage(fresh);
}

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
    feedback.textContent = t('game.correct', {
      gain: response.gain,
      rank: rankLabel(response.rank),
    });
    feedback.className = 'feedback feedback--good';
    return;
  }
  triesLeft = response.triesLeft;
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

$('replay').addEventListener('click', async () => {
  const response = await request(socket, 'game:restart', {});
  if (!response.ok) errorBox.textContent = t(`error.${response.error}`);
});

$('back-lobby').addEventListener('click', async () => {
  const response = await request(socket, 'game:lobby', {});
  if (!response.ok) errorBox.textContent = t(`error.${response.error}`);
});

async function join(profile) {
  setStatus('room.connecting');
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
    if (response.error !== 'network') saveToken(code, null);
    fail(response.error);
    return;
  }
  myId = response.you;
  saveToken(code, response.token);
  errorBox.textContent = '';
  setStatus('');
  $('enter-form').hidden = true;
  if (response.catalog) catalog = response.catalog;
  phaseKey = '';
  $('lobby').hidden = false;
  renderPlayers(response.snapshot);
  if (response.game) {
    onGameState(response.game);
    if (response.me) {
      myFound = response.me.found;
      triesLeft = response.me.triesLeft;
      $('answer-form').hidden = response.game.phase !== 'question' || myFound || triesLeft <= 0;
    }
  }
}

function start(profile) {
  socket = connect();
  socket.on('room:state', renderPlayers);
  socket.on('game:state', onGameState);
  socket.on('room:kicked', () => {
    left = true;
    saveToken(code, null);
    socket.disconnect();
    $('game').hidden = true;
    fail('kicked');
  });
  socket.on('connect', () => void join(profile));
  socket.on('disconnect', (reason) => {
    if (left) return;
    if (reason === 'io server disconnect') fail('room_not_found');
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

$('copy-link').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(`${location.origin}/s/${code}`);
    setStatus('room.copied');
  } catch {
    setStatus('');
  }
});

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
