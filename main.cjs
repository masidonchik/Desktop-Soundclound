const { app, BrowserWindow, ipcMain, shell, session } = require('electron');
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
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      preload: path.join(__dirname, 'preload.cjs'),
    },
  });

  ipcMain.handle('soundcloud-page', async (event, kind, path) => {
    const playlistArtwork = kind === 'artwork' && typeof path === 'string' &&
      /^\/[a-z0-9_-]{1,100}\/sets\/[a-z0-9_-]{1,200}$/i.test(path);
    if (event.sender !== window.webContents || event.senderFrame !== window.webContents.mainFrame ||
        typeof path !== 'string' || (!playlistArtwork && !/^\/[a-z0-9_-]{1,100}(?:\/[a-z0-9_-]{1,200})?$/i.test(path))) {
      throw new Error('Invalid SoundCloud page.');
    }
    const track = path.split('/').length === 3;
    const suffix = kind === 'artist' && !track ? '/tracks'
      : kind === 'related' && track ? '/recommended'
      : kind === 'artwork' && (track || playlistArtwork) ? '' : null;
    const discoveryTag = kind === 'discovery' && ['/electronic', '/hip-hop', '/indie'].includes(path);
    if (suffix === null && !discoveryTag) throw new Error('Invalid SoundCloud page type.');

    const listingPath = discoveryTag ? '/tags' + path : path + suffix;
    const response = await fetch(`https://soundcloud.com${listingPath}`, {
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error('SoundCloud page unavailable.');
    const page = await response.text();
    if (kind === 'artwork') {
      return page.match(/<meta property="og:image" content="(https:\/\/i[1-4]\.sndcdn\.com\/[^"<>]+)"/i)?.[1] || '';
    }
    // Public listings include structured markup for visitors without scripts.
    for (const [, section] of page.matchAll(/<noscript>([\s\S]*?)<\/noscript>/gi)) {
      if (/<article\b/i.test(section)) return section;
    }
    return '';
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
