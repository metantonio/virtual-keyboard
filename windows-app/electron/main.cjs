const { app, BrowserWindow, ipcMain, session } = require('electron');
const path = require('node:path');
const { WindowsKeyInjector } = require('./keyInjector.cjs');

let mainWindow = null;
const keyInjector = new WindowsKeyInjector();

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 960,
    minHeight: 680,
    backgroundColor: '#0b0f19',
    title: 'Virtual Surface Keyboard — Windows',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  // Grant camera permission automatically for local app
  session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
    if (permission === 'media' || permission === 'mediaKeySystem') {
      callback(true);
    } else {
      callback(false);
    }
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL || 'http://localhost:5173';
  if (!app.isPackaged) {
    mainWindow.loadURL(devUrl).catch(() => {
      mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
    });
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }
}

app.whenReady().then(() => {
  keyInjector.start();
  createWindow();

  ipcMain.handle('keyboard:inject', (_event, payload) => {
    return keyInjector.sendKey(payload);
  });

  ipcMain.handle('window:always-on-top', (_event, enabled) => {
    if (mainWindow) {
      mainWindow.setAlwaysOnTop(Boolean(enabled), 'floating');
      return true;
    }
    return false;
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('before-quit', () => {
  keyInjector.stop();
});

app.on('window-all-closed', () => {
  keyInjector.stop();
  if (process.platform !== 'darwin') app.quit();
});
