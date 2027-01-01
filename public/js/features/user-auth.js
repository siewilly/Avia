import { $ } from '../core/dom.js';
import { fetchCurrentUser, logoutUser } from '../services/user-auth.service.js';

export function initUserAuth({ onAuthChange }) {
  const headerGuestActions = $('headerGuestActions');
  const headerUserActions = $('headerUserActions');
  const headerUserLabel = $('headerUserLabel');
  const logoutBtn = $('userLogoutBtn');
  const authPrompt = $('userAuthPrompt');
  const boundNicknameBox = $('boundNicknameBox');
  const boundNicknameText = $('boundNicknameText');
  const boundUsernameText = $('boundUsernameText');

  function applyUser(user) {
    if (user) {
      headerGuestActions.style.display = 'none';
      headerUserActions.style.display = 'flex';
      headerUserLabel.textContent = `👤 ${user.nickname}`;
      authPrompt.style.display = 'none';
      boundNicknameBox.classList.add('show');
      boundNicknameText.textContent = user.nickname;
      boundUsernameText.textContent = `（@${user.username}）`;
    } else {
      headerGuestActions.style.display = 'flex';
      headerUserActions.style.display = 'none';
      authPrompt.style.display = 'block';
      boundNicknameBox.classList.remove('show');
      boundNicknameText.textContent = '';
      boundUsernameText.textContent = '';
    }

    if (typeof onAuthChange === 'function') {
      onAuthChange(user || null);
    }
  }

  logoutBtn.addEventListener('click', async () => {
    logoutBtn.disabled = true;
    try {
      await logoutUser();
      applyUser(null);
    } finally {
      logoutBtn.disabled = false;
    }
  });

  async function restoreSession() {
    try {
      const data = await fetchCurrentUser();
      applyUser(data.authenticated ? data.user : null);
    } catch {
      applyUser(null);
    }
  }

  return { restoreSession, applyUser };
}
