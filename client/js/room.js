import { avatarElement, fillAvatarSelects } from './avatar.js';
import { t, translatePage } from './i18n.js';
import { connect, request } from './net.js';
import { loadProfile, loadToken, saveProfile, saveToken } from './profile.js';

const $ = (id) => document.getElementById(id);
const code = location.pathname.split('/')[2]?.toUpperCase() ?? '';
const statusBox = $('status');
const errorBox = $('error');

translatePage();
$('room-code').textContent = code;
document.title = `${code} · Caboche`;

let socket = null;
let myId = null;
let left = false;

function setStatus(key) {
  statusBox.textContent = key ? t(key) : '';
}

function fail(key) {
  errorBox.textContent = t(`error.${key}`);
  $('lobby').hidden = true;
  $('back-home').hidden = false;
}

function renderPlayers(snapshot) {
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
    list.append(item);
  }
  $('player-count').textContent = `${snapshot.players.length}/${snapshot.maxPlayers}`;
}

async function join(profile) {
  setStatus('room.connecting');
  const response = await request(socket, 'room:join', {
    code,
    nickname: profile.nickname,
    avatar: profile.avatar,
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
  $('lobby').hidden = false;
  renderPlayers(response.snapshot);
}

function start(profile) {
  socket = connect();
  socket.on('room:state', renderPlayers);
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
  fillAvatarSelects($('shape'), $('color'), profile.avatar);
  form.hidden = false;
  $('nickname').focus();
  form.onsubmit = (event) => {
    event.preventDefault();
    const next = {
      nickname: $('nickname').value.trim().replace(/\s+/g, ' '),
      avatar: { shape: $('shape').value, color: $('color').value },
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

const profile = loadProfile();
if (loadToken(code) || profile.nickname) start(profile);
else askNickname(profile);
