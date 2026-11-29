const { app, BrowserWindow, shell, session } = require('electron');
const path = require('node:path');

const externalHosts = new Set(['soundcloud.com', 'www.soundcloud.com', 'on.soundcloud.com', 'snd.sc']);

app.whenReady().then(async () => {
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
  const window = new BrowserWindow({
    width: 1140,
    height: 790,
    minWidth: 680,
    minHeight: 570,
    title: 'Cloud Deck',
    backgroundColor: '#080808',
    autoHideMenuBar: true,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
  });

  window.webContents.on('will-navigate', (event) => event.preventDefault());
  window.webContents.setWindowOpenHandler(({ url }) => {
    const destination = new URL(url);
    if (destination.protocol === 'https:' && !destination.port && externalHosts.has(destination.hostname)) {
      void shell.openExternal(destination.href);
    }
    return { action: 'deny' };
  });

  await window.loadFile(path.join(__dirname, 'index.html'));
});

app.on('window-all-closed', () => app.quit());
