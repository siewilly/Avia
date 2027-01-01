const { contextBridge, ipcRenderer } = require('electron');

function on(channel, handler) {
  const listener = (_event, payload) => handler(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

contextBridge.exposeInMainWorld('aviaDesktop', {
  getConfig: () => ipcRenderer.invoke('get-config'),
  saveConfig: (partial) => ipcRenderer.invoke('save-config', partial),
  adminStatus: () => ipcRenderer.invoke('admin-status'),
  adminLogin: (username, password) => ipcRenderer.invoke('admin-login', { username, password }),
  adminLogout: () => ipcRenderer.invoke('admin-logout'),
  userLogin: (username, password) => ipcRenderer.invoke('user-login', { username, password }),
  userLogout: () => ipcRenderer.invoke('user-logout'),
  getQuota: () => ipcRenderer.invoke('get-quota'),
  submitFeed: (food, message = '') => ipcRenderer.invoke('submit-feed', { food, message }),
  submitPet: () => ipcRenderer.invoke('submit-pet'),
  getConfirmations: () => ipcRenderer.invoke('get-confirmations'),
  confirmMeal: (mealId, note = '') => ipcRenderer.invoke('confirm-meal', { mealId, note }),
  sendBroadcast: (message) => ipcRenderer.invoke('send-broadcast', { message }),
  getReminderSettings: () => ipcRenderer.invoke('get-reminder-settings'),
  setDnd: (enabled) => ipcRenderer.invoke('set-dnd', enabled),
  openSettings: () => ipcRenderer.invoke('open-settings'),
  openExternal: (targetPath = '/') => ipcRenderer.invoke('open-external', targetPath),
  reconnectSse: () => ipcRenderer.invoke('reconnect-sse'),
  testDesktopNotification: () => ipcRenderer.invoke('test-desktop-notification'),
  moveWindowBy: (dx, dy) => ipcRenderer.send('move-window-by', { dx, dy }),
  setIgnoreMouse: (ignore) => ipcRenderer.send('set-ignore-mouse', ignore),
  showNotification: (payload) => ipcRenderer.send('show-notification', payload),
  onConfigUpdated: (handler) => on('config-updated', handler),
  onSseEvent: (handler) => on('sse-event', handler),
  onSseStatus: (handler) => on('sse-status', handler),
  onOpenReminderAction: (handler) => on('open-reminder-action', handler),
  onOpenActionPanel: (handler) => on('open-action-panel', handler),
});
