import { mountAvatarPicker } from './avatar.js';
import { t, translatePage } from './i18n.js';
import { setupTextSize } from './textsize.js';
import { connect, request } from './net.js';
import { loadPlayerId, loadProfile, saveProfile, saveToken } from './profile.js';
import { avatarElement } from './avatar.js';
import { themeColor, themeIcon } from './themes.js';

const CODE_PATTERN = /^[ABCDEFGHJKMNPQRSTUVWXYZ]{4}$|^[ABCDEFGHJKMNPQRSTUVWXYZ]{6}$/;

const $ = (id) => document.getElementById(id);
const nicknameInput = $('nickname');
const codeInput = $('code');
const errorBox = $('error');

translatePage();

/** Trois vraies cartes de la banque, en éventail, pour montrer le jeu dès l'arrivée. */
const FAN = [
  ['ardennes', 'Quel poète est né à Charleville en 1854 ?'],
  ['monuments', 'Dans quel pays se trouve le Machu Picchu ?'],
  ['musique', 'Quel groupe britannique a chanté «\u00a0Bohemian Rhapsody\u00a0» ?'],
];
for (const [theme, prompt] of FAN) {
  const card = document.createElement('div');
  card.className = 'fan__card';
  card.style.setProperty('--famille', themeColor(theme));
  const band = document.createElement('div');
  band.className = 'fan__band';
  band.append(themeIcon(theme), document.createTextNode(t(`theme.${theme}`)));
  const text = document.createElement('p');
  text.className = 'fan__prompt';
  text.textContent = prompt;
  card.append(band, text, themeIcon(theme, 'glyph fan__corner'));
  $('fan').append(card);
}
setupTextSize(document.getElementById('text-size'));
const profile = loadProfile();
nicknameInput.value = profile.nickname;
const readAvatar = mountAvatarPicker($('pawn-picker'), profile.avatar);

function currentProfile() {
  return {
    nickname: nicknameInput.value.trim().replace(/\s+/g, ' '),
    avatar: readAvatar(),
  };
}

function showError(key) {
  errorBox.textContent = key ? t(`error.${key}`) : '';
}

function checkNickname(nickname) {
  const length = [...nickname].length;
  if (length < 2 || length > 16) return 'nickname_length';
  return null;
}

$('create').addEventListener('click', async () => {
  const me = currentProfile();
  const problem = checkNickname(me.nickname);
  if (problem) {
    showError(problem);
    nicknameInput.focus();
    return;
  }
  saveProfile(me);
  const socket = connect();
  const response = await request(socket, 'room:create', me);
  socket.disconnect();
  if (!response.ok) {
    showError(response.error);
    return;
  }
  saveToken(response.code, response.token);
  location.assign(`/s/${response.code}`);
});

$('join-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const code = codeInput.value.trim().toUpperCase();
  if (!CODE_PATTERN.test(code)) {
    showError('code_format');
    codeInput.focus();
    return;
  }
  void goToRoom(code);
});

/** Vérifie le pseudo et l'existence du salon, puis l'ouvre. */
async function goToRoom(code) {
  const me = currentProfile();
  const problem = checkNickname(me.nickname);
  if (problem) {
    showError(problem);
    nicknameInput.focus();
    return;
  }
  saveProfile(me);
  try {
    const res = await fetch(`/api/rooms/${code}`);
    if (!res.ok) {
      showError(res.status === 429 ? 'too_many_attempts' : 'room_not_found');
      return;
    }
  } catch {
    showError('network');
    return;
  }
  location.assign(`/s/${code}`);
}

codeInput.addEventListener('input', () => {
  codeInput.value = codeInput.value.toUpperCase();
});

/* ---------- Tables ouvertes ---------- */

loadPlayerId();

function themesLabel(themes) {
  if (!themes.length) return t('home.tables.allThemes');
  const names = themes.slice(0, 2).map((th) => t(`theme.${th}`));
  const rest = themes.length - names.length;
  return rest > 0 ? `${names.join(', ')} ${t('home.tables.more', { n: rest })}` : names.join(', ');
}

function tableItem(room) {
  const name = room.host?.nickname ?? '?';
  const item = document.createElement('li');
  item.className = 'table-item';
  if (room.playing) item.classList.add('table-item--playing');

  const seat = document.createElement('div');
  seat.className = 'table-item__seat';
  if (room.host) seat.append(avatarElement(room.host.avatar));

  const main = document.createElement('div');
  main.className = 'table-item__main';
  const title = document.createElement('p');
  title.className = 'table-item__name';
  title.textContent = t('home.tables.of', { name });
  const meta = document.createElement('p');
  meta.className = 'table-item__meta';
  const state = document.createElement('span');
  state.className = 'table-item__state';
  state.textContent = room.playing
    ? t('home.tables.playing', { n: room.round, total: room.rounds })
    : t('home.tables.waiting');
  const players =
    room.players === 1
      ? t('home.tables.playersOne')
      : t('home.tables.players', { n: room.players, max: room.maxPlayers });
  meta.append(
    state,
    document.createTextNode(` ${players} · ${t(`difficulty.${room.difficulty}`)}`),
  );
  const themes = document.createElement('p');
  themes.className = 'table-item__themes';
  for (const th of room.themes.slice(0, 4)) {
    const icon = themeIcon(th, 'glyph table-item__glyph');
    icon.style.setProperty('--famille', themeColor(th));
    themes.append(icon);
  }
  themes.append(document.createTextNode(themesLabel(room.themes)));
  main.append(title, meta, themes);

  const join = document.createElement('button');
  join.type = 'button';
  join.className = 'table-item__join';
  join.textContent = t('home.tables.join');
  join.setAttribute('aria-label', t('home.tables.joinLabel', { name }));
  join.addEventListener('click', () => void goToRoom(room.code));

  item.append(seat, main, join);
  return item;
}

let lastTables = '';

async function refreshTables() {
  let rooms;
  try {
    const res = await fetch('/api/rooms', { cache: 'no-store' });
    rooms = (await res.json()).rooms;
  } catch {
    $('tables-empty').textContent = t('home.tables.error');
    $('tables-empty').hidden = false;
    return;
  }
  // Pas de redessin si rien n'a changé : le focus clavier reste en place.
  const key = JSON.stringify(rooms);
  if (key === lastTables) return;
  lastTables = key;
  $('tables').replaceChildren(...rooms.map(tableItem));
  $('tables-count').textContent = rooms.length ? String(rooms.length) : '';
  $('tables-empty').textContent = t('home.tables.empty');
  $('tables-empty').hidden = rooms.length > 0;
}

void refreshTables();
setInterval(() => {
  if (document.visibilityState === 'visible') void refreshTables();
}, 8000);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') void refreshTables();
});
