const {
  app,
  BrowserWindow,
  Tray,
  Menu,
  globalShortcut,
  Notification,
  nativeImage,
  screen,
  ipcMain,
  dialog,
  shell,
} = require('electron');
const path = require('path');
const http = require('http');
const fs = require('fs');
const crypto = require('crypto');

// ── Config ──────────────────────────────────────────────────────────────────
const API_BASE = 'http://localhost:3000';
const USER = process.env.COLINKS_USER || 'vishnu';
const COFOUNDER = USER === 'kushman' ? 'vishnu' : 'kushman';
const POLL_INTERVAL = 5000;
const SYNC_INTERVAL = 30000;

let tray = null;
let win = null;
let lastKnownCofounderCount = -1; // -1 = first poll, skip notifications

// ── App Setup ───────────────────────────────────────────────────────────────
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
}

app.on('second-instance', () => {
  if (win) toggleWindow();
});

app.whenReady().then(() => {
  if (app.dock) app.dock.hide();
  createTray();
  createWindow();
  registerShortcuts();
  startPolling();
  startAutoSync();
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
});

app.on('window-all-closed', (e) => e.preventDefault());

// ── Tray ────────────────────────────────────────────────────────────────────
function createTray() {
  // Try loading custom icon, fall back to system image
  const iconPath = path.join(__dirname, 'assets', 'trayTemplate.png');
  let icon;
  if (fs.existsSync(iconPath)) {
    icon = nativeImage.createFromPath(iconPath);
  } else {
    // Programmatically create a simple chat bubble icon
    icon = createChatBubbleIcon();
  }
  icon.setTemplateImage(true);

  tray = new Tray(icon);
  tray.setToolTip('CoLinks');

  const contextMenu = Menu.buildFromTemplate([
    { label: 'Open Chat', accelerator: 'CmdOrCtrl+Shift+K', click: () => toggleWindow() },
    { label: 'Sync Now', click: () => triggerSync() },
    { type: 'separator' },
    { label: `Signed in as ${USER}`, enabled: false },
    { type: 'separator' },
    { label: 'Quit', click: () => app.quit() },
  ]);

  tray.setContextMenu(contextMenu);
  tray.on('click', () => toggleWindow());
}

function createChatBubbleIcon() {
  // Create a simple 22x22 chat bubble as a data URL
  const size = 44; // @2x
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
    <path d="M8 6C5.8 6 4 7.8 4 10v12c0 2.2 1.8 4 4 4h2l4 6 4-6h2c2.2 0 4-1.8 4-4V10c0-2.2-1.8-4-4-4H8z"
          fill="black" fill-rule="evenodd"/>
    <circle cx="14" cy="16" r="2" fill="white"/>
    <circle cx="22" cy="16" r="2" fill="white"/>
    <circle cx="30" cy="16" r="2" fill="white"/>
  </svg>`;

  const dataUrl = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
  return nativeImage.createFromDataURL(dataUrl);
}

// ── Window ──────────────────────────────────────────────────────────────────
function createWindow() {
  const { width: screenWidth } = screen.getPrimaryDisplay().workAreaSize;

  win = new BrowserWindow({
    width: 480,
    height: 620,
    x: Math.round(screenWidth / 2 - 240),
    y: 80,
    frame: false,
    transparent: true,
    vibrancy: 'under-window',
    visualEffectState: 'active',
    titleBarStyle: 'hidden',
    resizable: false,
    movable: true,
    hasShadow: true,
    skipTaskbar: true,
    show: false,
    alwaysOnTop: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  win.on('blur', () => {
    setTimeout(() => {
      if (win && !win.isDestroyed() && !win.isFocused()) {
        win.hide();
      }
    }, 150);
  });
}

function toggleWindow() {
  if (!win || win.isDestroyed()) {
    createWindow();
    return;
  }

  if (win.isVisible()) {
    win.hide();
  } else {
    // Reposition to center of current screen
    const { width: screenWidth } = screen.getPrimaryDisplay().workAreaSize;
    win.setPosition(Math.round(screenWidth / 2 - 240), 80);
    win.show();
    win.focus();
    win.webContents.send('window-shown');
  }
}

// ── Shortcuts ───────────────────────────────────────────────────────────────
function registerShortcuts() {
  globalShortcut.register('CommandOrControl+Shift+K', toggleWindow);
}

// ── Polling ─────────────────────────────────────────────────────────────────
function pollMessages() {
  httpGet(`${API_BASE}/api/messages`, (err, data) => {
    if (err) return;

    try {
      const parsed = JSON.parse(data);
      const messages = parsed.messages || [];

      // Check for new cofounder messages
      const cofounderMessages = messages.filter((m) => m.author === COFOUNDER);
      const cofounderCount = cofounderMessages.length;

      if (lastKnownCofounderCount >= 0 && cofounderCount > lastKnownCofounderCount) {
        const newMsgs = cofounderMessages.slice(lastKnownCofounderCount);
        newMsgs.forEach((msg) => {
          showNotification(msg);
        });
      }

      lastKnownCofounderCount = cofounderCount;

      // Forward to renderer
      if (win && !win.isDestroyed()) {
        win.webContents.send('messages-updated', messages);
      }
    } catch (e) {
      // parse error, ignore
    }
  });
}

function startPolling() {
  pollMessages(); // initial load
  setInterval(pollMessages, POLL_INTERVAL);
}

// ── Auto Sync ───────────────────────────────────────────────────────────────
function triggerSync() {
  const req = http.request(`${API_BASE}/api/sync`, { method: 'POST' });
  req.on('error', () => {});
  req.end();
}

function startAutoSync() {
  setInterval(triggerSync, SYNC_INTERVAL);
}

// ── Notifications ───────────────────────────────────────────────────────────
function showNotification(msg) {
  const notif = new Notification({
    title: capitalize(COFOUNDER),
    body: msg.content || '(attachment)',
    silent: false,
  });

  notif.on('click', () => {
    if (!win.isVisible()) toggleWindow();
  });

  notif.show();
}

// ── IPC Handlers ────────────────────────────────────────────────────────────
ipcMain.handle('get-user', () => USER);
ipcMain.handle('get-cofounder', () => COFOUNDER);

ipcMain.on('dismiss-window', () => {
  if (win && !win.isDestroyed()) win.hide();
});

ipcMain.handle('select-file', async () => {
  const result = await dialog.showOpenDialog(win, {
    properties: ['openFile'],
    buttonLabel: 'Attach',
  });
  if (result.canceled || result.filePaths.length === 0) return null;
  return result.filePaths[0];
});

ipcMain.handle('sync', async () => {
  return new Promise((resolve) => {
    const req = http.request(`${API_BASE}/api/sync`, { method: 'POST' }, (res) => {
      let data = '';
      res.on('data', (chunk) => (data += chunk));
      res.on('end', () => {
        try { resolve(JSON.parse(data)); } catch { resolve({ success: true }); }
        // Refresh messages after sync
        setTimeout(pollMessages, 500);
      });
    });
    req.on('error', () => resolve({ success: false }));
    req.end();
  });
});

ipcMain.handle('send-message', async (_, { content, type, filePath }) => {
  return new Promise((resolve) => {
    const message = {
      id: crypto.randomUUID(),
      type: type || 'text',
      content: content || '',
      timestamp: new Date().toISOString(),
    };

    const boundary = '----CoLinksFormBoundary' + Date.now();
    const parts = [];

    // Message part
    parts.push(
      `--${boundary}\r\n` +
      `Content-Disposition: form-data; name="message"\r\n\r\n` +
      JSON.stringify(message) + `\r\n`
    );

    // File part (if any)
    let fileBuffer = null;
    if (filePath && fs.existsSync(filePath)) {
      const fileName = path.basename(filePath);
      fileBuffer = fs.readFileSync(filePath);
      parts.push(
        `--${boundary}\r\n` +
        `Content-Disposition: form-data; name="file"; filename="${fileName}"\r\n` +
        `Content-Type: application/octet-stream\r\n\r\n`
      );
    }

    const closing = `\r\n--${boundary}--\r\n`;

    // Build the body as a Buffer for binary safety
    const buffers = [Buffer.from(parts[0], 'utf-8')];
    if (fileBuffer) {
      buffers.push(Buffer.from(parts[1], 'utf-8'));
      buffers.push(fileBuffer);
    }
    buffers.push(Buffer.from(closing, 'utf-8'));
    const body = Buffer.concat(buffers);

    const url = new URL(`${API_BASE}/api/send`);
    const req = http.request(
      {
        hostname: url.hostname,
        port: url.port,
        path: url.pathname,
        method: 'POST',
        headers: {
          'Content-Type': `multipart/form-data; boundary=${boundary}`,
          'Content-Length': body.length,
        },
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => (data += chunk));
        res.on('end', () => {
          try {
            resolve(JSON.parse(data));
          } catch {
            resolve({ success: false });
          }
        });
      }
    );

    req.on('error', () => resolve({ success: false }));
    req.write(body);
    req.end();

    // Trigger immediate poll to show the sent message
    setTimeout(pollMessages, 500);
  });
});

ipcMain.handle('save-pasted-image', async (_, arrayBuffer, mimeType) => {
  const ext = mimeType === 'image/png' ? '.png' : mimeType === 'image/jpeg' ? '.jpg' : '.png';
  const tmpPath = path.join(app.getPath('temp'), `colinks-paste-${Date.now()}${ext}`);
  fs.writeFileSync(tmpPath, Buffer.from(arrayBuffer));
  return tmpPath;
});

ipcMain.on('open-external', (_, url) => {
  shell.openExternal(url);
});

// ── Helpers ─────────────────────────────────────────────────────────────────
function httpGet(url, callback) {
  const req = http.get(url, (res) => {
    let data = '';
    res.on('data', (chunk) => (data += chunk));
    res.on('end', () => callback(null, data));
  });
  req.on('error', (err) => callback(err));
}

function capitalize(str) {
  return str.charAt(0).toUpperCase() + str.slice(1);
}
