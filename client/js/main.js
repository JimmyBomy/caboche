import { fillAvatarSelects, avatarElement } from './avatar.js';
import { t, translatePage } from './i18n.js';
import { setupTextSize } from './textsize.js';
import { connect, request } from './net.js';
import { loadProfile, saveProfile, saveToken } from './profile.js';

const CODE_PATTERN = /^[ABCDEFGHJKMNPQRSTUVWXYZ]{4}$/;

const $ = (id) => document.getElementById(id);
const nicknameInput = $('nickname');
const shapeSelect = $('shape');
const colorSelect = $('color');
const codeInput = $('code');
const errorBox = $('error');

translatePage();
setupTextSize(document.getElementById('text-size'));
const profile = loadProfile();
nicknameInput.value = profile.nickname;
fillAvatarSelects(shapeSelect, colorSelect, profile.avatar);

function currentProfile() {
  return {
    nickname: nicknameInput.value.trim().replace(/\s+/g, ' '),
    avatar: { shape: shapeSelect.value, color: colorSelect.value },
  };
}

function renderPreview() {
  $('avatar-preview').replaceChildren(avatarElement(currentProfile().avatar));
}
shapeSelect.addEventListener('change', renderPreview);
colorSelect.addEventListener('change', renderPreview);
renderPreview();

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
