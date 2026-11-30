import { mountAvatarPicker } from './avatar.js';
import { t, translatePage } from './i18n.js';
import { setupTextSize } from './textsize.js';
import { connect, request } from './net.js';
import { loadProfile, saveProfile, saveToken } from './profile.js';
import { themeColor, themeIcon } from './themes.js';

const CODE_PATTERN = /^[ABCDEFGHJKMNPQRSTUVWXYZ]{4}$/;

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

$('join-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const code = codeInput.value.trim().toUpperCase();
  if (!CODE_PATTERN.test(code)) {
    showError('code_format');
    codeInput.focus();
    return;
  }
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
      showError('room_not_found');
      return;
    }
  } catch {
    showError('network');
    return;
  }
  location.assign(`/s/${code}`);
});

codeInput.addEventListener('input', () => {
  codeInput.value = codeInput.value.toUpperCase();
});
