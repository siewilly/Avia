import { $ } from '../core/dom.js';
import {
  fetchAdminSession,
  loginAdmin,
  logoutAdmin,
} from '../services/admin-auth.service.js';

export function initAdminAuth({ onAuthChange }) {
  const adminToggle = $('adminToggle');
  const adminPanel = $('adminPanel');
  const emailInput = $('email');
  const passwordInput = $('password');
  const loginBtn = $('loginBtn');
  const loginStatus = $('loginStatus');
  const loginBox = $('loginBox');
  const adminArea = $('adminArea');
  const logoutBtn = $('logoutBtn');

  function applyState(authenticated) {
    loginBox.style.display = authenticated ? 'none' : 'block';
    adminArea.style.display = authenticated ? 'block' : 'none';
    if (typeof onAuthChange === 'function') {
      onAuthChange(authenticated);
    }
  }

  adminToggle.addEventListener('click', () => {
    adminPanel.classList.toggle('show');
  });

  async function handleLogin() {
    if (loginBtn.disabled) return;
    loginBtn.disabled = true;
    loginStatus.textContent = '登入中…';

    try {
      await loginAdmin(emailInput.value.trim(), passwordInput.value);
      loginStatus.textContent = '登入成功';
      passwordInput.value = '';
      applyState(true);
    } catch (err) {
      loginStatus.textContent = err.message || '登入失敗，請確認帳密';
    } finally {
      loginBtn.disabled = false;
    }
  }

  loginBtn.addEventListener('click', handleLogin);
  for (const input of [emailInput, passwordInput]) {
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') handleLogin();
    });
  }

  logoutBtn.addEventListener('click', async () => {
    logoutBtn.disabled = true;
    try {
      await logoutAdmin();
      loginStatus.textContent = '已登出';
      applyState(false);
    } catch (err) {
      loginStatus.textContent = `登出時發生錯誤：${err.message}`;
    } finally {
      logoutBtn.disabled = false;
    }
  });

  async function restoreSession() {
    try {
      const data = await fetchAdminSession();
      applyState(Boolean(data.authenticated));
    } catch {
      applyState(false);
    }
  }

  return { restoreSession };
}
