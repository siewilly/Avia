import { $ } from '../../js/core/dom.js';
import {
  fetchCurrentUser,
  loginUser,
  logoutUser,
  registerUser,
} from '../../js/services/user-auth.service.js';

const params = new URLSearchParams(window.location.search);
const initialMode = params.get('mode') === 'register' ? 'register' : 'login';

const headingEl = $('authHeading');
const subtitleEl = $('authSubtitle');
const alreadyLoggedInEl = $('alreadyLoggedIn');
const loggedInSummaryEl = $('loggedInSummary');
const logoutBtn = $('authPageLogoutBtn');
const formBoxEl = $('authFormBox');
const tabLogin = $('authTabLogin');
const tabRegister = $('authTabRegister');
const usernameInput = $('authUsername');
const nicknameGroup = $('registerNicknameGroup');
const nicknameInput = $('authNickname');
const passwordInput = $('authPassword');
const confirmGroup = $('registerConfirmGroup');
const confirmInput = $('authPasswordConfirm');
const submitBtn = $('authSubmitBtn');
const statusEl = $('authStatus');
const permBanBox = $('authPermBanBox');
const permBanDetail = $('authPermBanDetail');

let mode = initialMode;

function hidePermBanBox() {
  if (permBanBox) permBanBox.style.display = 'none';
}

function showPermBanBox(reason = '') {
  if (!permBanBox) return;
  if (permBanDetail) {
    permBanDetail.textContent = reason
      ? `最後一次封禁理由：${reason}（此帳號已累計 3 次違規，已被永久封禁且無法登入。）`
      : '此帳號已累計 3 次違規，已被永久封禁且無法登入。';
  }
  permBanBox.style.display = 'block';
}

function setMode(nextMode) {
  mode = nextMode === 'register' ? 'register' : 'login';
  const isRegister = mode === 'register';

  tabLogin.classList.toggle('active', !isRegister);
  tabRegister.classList.toggle('active', isRegister);
  nicknameGroup.style.display = isRegister ? 'block' : 'none';
  confirmGroup.style.display = isRegister ? 'block' : 'none';
  passwordInput.autocomplete = isRegister ? 'new-password' : 'current-password';
  submitBtn.textContent = isRegister ? '註冊並前往餵食中心' : '登入帳號';
  headingEl.textContent = isRegister ? '註冊飼養員帳號' : '登入飼養員帳號';
  subtitleEl.textContent = isRegister
    ? '註冊時填寫的顯示暱稱會與帳號綁定，餵食紀錄將自動使用此暱稱。'
    : '登入後即可餵食與摸摸 Avia；還沒帳號的話請點上方「註冊」。';
  statusEl.textContent = '';
  hidePermBanBox();

  const nextUrl = `${window.location.pathname}?mode=${mode}`;
  window.history.replaceState(null, '', nextUrl);
}

function showLoggedIn(user) {
  alreadyLoggedInEl.classList.add('show');
  formBoxEl.style.display = 'none';
  headingEl.textContent = '你已登入飼養員帳號';
  subtitleEl.textContent = '現在可以直接回到首頁餵食與摸摸 Avia。';
  loggedInSummaryEl.textContent = `👤 帳號：@${user.username}　｜　綁定暱稱：${user.nickname}`;
}

function showForm() {
  alreadyLoggedInEl.classList.remove('show');
  formBoxEl.style.display = 'block';
  setMode(mode);
}

async function handleSubmit() {
  if (submitBtn.disabled) return;
  statusEl.textContent = '';
  hidePermBanBox();

  const username = usernameInput.value.trim();
  const password = passwordInput.value;

  if (mode === 'register') {
    const nickname = nicknameInput.value.trim();
    if (!nickname) {
      statusEl.textContent = '請輸入顯示暱稱（1–20 字）';
      nicknameInput.focus();
      return;
    }
    if (password !== confirmInput.value) {
      statusEl.textContent = '兩次輸入的密碼不一致';
      confirmInput.focus();
      return;
    }
  }

  submitBtn.disabled = true;
  statusEl.textContent = mode === 'register' ? '註冊中…' : '登入中…';

  try {
    if (mode === 'register') {
      await registerUser({
        username,
        nickname: nicknameInput.value.trim(),
        password,
      });
      window.location.href = '../';
    } else {
      const res = await loginUser({ username, password });
      window.location.href = res?.user?.isAdmin ? '../avia/' : '../';
    }
  } catch (err) {
    if (err.code === 'ACCOUNT_PERMANENTLY_BANNED') {
      showPermBanBox(err.banReason || '');
      statusEl.textContent = '';
    } else {
      statusEl.textContent = err.message || '操作失敗，請稍後再試';
    }
    submitBtn.disabled = false;
  }
}

tabLogin.addEventListener('click', () => setMode('login'));
tabRegister.addEventListener('click', () => setMode('register'));
submitBtn.addEventListener('click', handleSubmit);

for (const input of [usernameInput, nicknameInput, passwordInput, confirmInput]) {
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') handleSubmit();
  });
}

logoutBtn.addEventListener('click', async () => {
  logoutBtn.disabled = true;
  try {
    await logoutUser();
    showForm();
  } catch (err) {
    statusEl.textContent = err.message || '登出失敗';
  } finally {
    logoutBtn.disabled = false;
  }
});

setMode(initialMode);

fetchCurrentUser()
  .then((data) => {
    if (data.authenticated && data.user) {
      if (data.user.isAdmin) {
        window.location.replace('../avia/');
        return;
      }
      showLoggedIn(data.user);
    }
  })
  .catch(() => {
    // Stay on form view if session check fails
  });
