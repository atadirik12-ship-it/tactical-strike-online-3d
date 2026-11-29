const { app, BrowserWindow, dialog } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
let mainWindow;
let gameServer;
const PORT = Number(process.env.TSO_PORT || 3187);

async function startLocalServer() {
  process.env.PORT = String(PORT);
  process.env.HOST = '127.0.0.1';
  process.env.TSO_DATA_DIR = path.join(app.getPath('userData'), 'data');
  const serverFile = path.join(app.getAppPath(), 'server.js');
  const { startServer } = await import(pathToFileURL(serverFile).href);
  gameServer = await startServer(PORT, '127.0.0.1');
  const address = gameServer.address();
  if (!address || !gameServer.listening) throw new Error('Yerel sunucu dinlemeye başlamadı.');
  return address.port;
}

async function createWindow() {
  try {
    const port = await startLocalServer();
    mainWindow = new BrowserWindow({
      width: 1440, height: 900, minWidth: 900, minHeight: 600,
      backgroundColor: '#080d14', autoHideMenuBar: true,
      webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true }
    });
    await mainWindow.loadURL(`http://127.0.0.1:${port}`);
    mainWindow.on('closed', () => { mainWindow = null; });
  } catch (error) {
    dialog.showErrorBox('Tactical Strike Online - Başlatma Hatası',
      `${error?.stack || error?.message || String(error)}\n\nVeri klasörü: ${app.getPath('userData')}`);
    app.quit();
  }
}

app.whenReady().then(createWindow);
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('before-quit', () => { if (gameServer?.listening) gameServer.close(); });
app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
