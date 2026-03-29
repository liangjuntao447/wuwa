const { app, BrowserWindow, session, ipcMain, Menu, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');

// 限制Node内存，减少Electron整体占用（根据实际机器可调）
app.commandLine.appendSwitch('js-flags', '--max-old-space-size=512');


const userDataPath = app.getPath('userData');
const accountsFile = path.join(userDataPath, 'accounts.json');

let accounts = [
  { id: 'acc-1', name: '账号A' },
  { id: 'acc-2', name: '账号B' }
];

function loadAccounts() {
  if (fs.existsSync(accountsFile)) {
    try {
      accounts = JSON.parse(fs.readFileSync(accountsFile, 'utf-8'));
    } catch (e) {
      console.warn('加载账号失败，使用默认账号', e);
      accounts = [
        { id: 'acc-1', name: '账号A' },
        { id: 'acc-2', name: '账号B' }
      ];
      saveAccounts();
    }
  } else {
    saveAccounts();
  }
}

function saveAccounts() {
  fs.writeFileSync(accountsFile, JSON.stringify(accounts, null, 2), 'utf-8');
}

let launcherWin;
let gameWindows = [];

function createLauncher() {
  console.log('[main] createLauncher');
  loadAccounts();
  launcherWin = new BrowserWindow({
    width: 520,
    height: 760,
    resizable: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
    }
  });
  launcherWin.loadFile('launcher.html');
  Menu.setApplicationMenu(null);
}

function createGameWindow(accountId, width = 375, height = 812) {
  const account = accounts.find(a => a.id === accountId);
  if (!account) return;

  const ses = session.fromPartition(`persist:${accountId}`);

  // 限制范围内多窗口，关闭最旧窗口，避免内存飙高
  if (gameWindows.length >= 6) {
    const oldWin = gameWindows.shift();
    if (oldWin && !oldWin.isDestroyed()) oldWin.close();
  }

  const win = new BrowserWindow({
    width: Math.max(320, Number(width) || 375),
    height: Math.max(320, Number(height) || 812),
    autoHideMenuBar: true,
    backgroundColor: '#000000',
    webPreferences: {
      session: ses,
      preload: path.join(__dirname, 'preload.js'),
      devTools: false,
      nodeIntegration: false,
      contextIsolation: true,
      enableBlinkFeatures: 'TouchEvents',
      backgroundThrottling: true,
      webgl: false,
      sandbox: true,
      enablePreferredSizeMode: true
    }
  });

  const mobileUA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1";
  win.webContents.setUserAgent(mobileUA);

  win.loadURL('https://mc.kurogames.com/cloud/#/');

  win.webContents.on('dom-ready', () => {
    win.webContents.executeJavaScript(`
      if (navigator.maxTouchPoints !== 1) {
        Object.defineProperty(navigator, 'maxTouchPoints', { get: () => 1, configurable: true });
      }
      Object.defineProperty(window, 'ontouchstart', { value: null, configurable: true });
      window.onbeforeunload = null;
      window.onunload = null;
    `).catch(console.warn);

    try {
      win.webContents.enableDeviceEmulation({
        screenPosition: 'mobile',
        screenSize: { width: 375, height: 812 },
        viewPosition: { x: 0, y: 0 },
        deviceScaleFactor: 3,
        fitToView: true,
        mobile: true
      });
    } catch (e) {
      console.warn('无法开启设备模拟', e);
    }
  });

  win.webContents.on('will-prevent-unload', (event) => {
    event.preventDefault();
    win.close();
  });

  win.on('close', (event) => {
    if (win && !win.isDestroyed()) {
      // 强制清除页面 onbeforeunload，避免弹窗卡死
      event.preventDefault();
      win.webContents.executeJavaScript('window.onbeforeunload = null; window.onunload = null;').finally(() => {
        win.destroy();
      });
    }
  });

  win.on('closed', () => {
    gameWindows = gameWindows.filter(w => w !== win);
  });

  gameWindows.push(win);

  // 小量内存保持: 要求每30秒检查，回收不活跃的窗口缓存。
  setTimeout(() => {
    if (!win.isDestroyed()) {
      win.webContents.clearHistory();
      win.webContents.session.clearCache().catch(() => {});
    }
  }, 30 * 1000);

  win.webContents.on('before-input-event', (event, input) => {
    if ((input.control || input.meta) && input.shift && (input.key === 'I' || input.key === 'F12')) {
      event.preventDefault();
    }
  });
}

ipcMain.on('open-account', (event, accountId, w, h) => {
  console.log('[main] open-account', accountId, w, h);
  createGameWindow(accountId, w, h);
});

ipcMain.handle('get-accounts', () => {
  console.log('[main] get-accounts', accounts);
  return accounts;
});

ipcMain.handle('add-account', (event, name) => {
  console.log('[main] add-account', name);
  const newAccount = {
    id: 'acc-' + Date.now(),
    name: (name || '').trim() || `账号${accounts.length + 1}`
  };
  accounts.push(newAccount);
  saveAccounts();
  return newAccount;
});

ipcMain.handle('delete-account', (event, accountId) => {
  console.log('[main] delete-account', accountId);
  accounts = accounts.filter(a => a.id !== accountId);
  saveAccounts();
  return true;
});

ipcMain.handle('rename-account', (event, accountId, newName) => {
  console.log('[main] rename-account', accountId, newName);
  const acc = accounts.find(a => a.id === accountId);
  if (!acc) return { success: false, message: '账号不存在' };
  acc.name = (newName || '').trim() || acc.name;
  saveAccounts();
  return { success: true, account: acc };
});

ipcMain.handle('close-all-windows', async () => {
  console.log('[main] close-all-windows');
  gameWindows.forEach(w => { if (!w.isDestroyed()) w.close(); });
  gameWindows = [];
  if (launcherWin && !launcherWin.isDestroyed()) launcherWin.close();
  return true;
});

ipcMain.handle('import-chrome-cookies', async (event, accountId) => {
  try {
    const cookieHeader = await getChromeCookiesForUrl('https://mc.kurogames.com');
    if (!cookieHeader) throw new Error('无法获取 Chrome Cookie');

    return { success: false, message: '该方法暂不可用，请使用“导入 Cookie 文件”方式' };
  } catch (error) {
    return { success: false, message: `导入失败: ${error.message || error}` };
  }
});

ipcMain.handle('import-cookie-file', async (event, accountId) => {
  if (!accountId) {
    return { success: false, message: '请先选择要导入 Cookie 的账号' };
  }

  try {
    const result = await dialog.showOpenDialog({
      title: '选择 Chrome 导出的 Cookie JSON 文件',
      properties: ['openFile'],
      filters: [{ name: 'JSON 文件', extensions: ['json'] }]
    });

    if (result.canceled || !result.filePaths.length) {
      return { success: false, message: '未选择文件' };
    }

    const filePath = result.filePaths[0];
    const content = fs.readFileSync(filePath, 'utf-8');
    const cookies = JSON.parse(content);
    if (!Array.isArray(cookies)) {
      return { success: false, message: 'Cookie 文件格式错误，需要数组' };
    }

    const ses = session.fromPartition(`persist:${accountId}`);
    for (const cookie of cookies) {
      const { name, value, domain, path: cookiePath, secure = true, httpOnly = false, expirationDate } = cookie;
      if (!name || value === undefined) continue;
      const url = domain?.startsWith('.') ? `https://${domain.slice(1)}` : `https://${domain || 'mc.kurogames.com'}`;
      await ses.cookies.set({
        url,
        name,
        value,
        domain,
        path: cookiePath || '/',
        secure,
        httpOnly,
        expirationDate,
      });
    }

    return { success: true, message: 'Cookie 文件已导入' };
  } catch (error) {
    return { success: false, message: `导入失败: ${error.message || error}` };
  }
});

ipcMain.handle('check-chrome-path', async () => {
  const home = os.homedir();
  let guessPath;
  if (process.platform === 'win32') {
    guessPath = path.join(process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local'), 'Google', 'Chrome', 'User Data', 'Default', 'Cookies');
  } else if (process.platform === 'darwin') {
    guessPath = path.join(home, 'Library', 'Application Support', 'Google', 'Chrome', 'Default', 'Cookies');
  } else {
    guessPath = path.join(home, '.config', 'google-chrome', 'Default', 'Cookies');
  }
  return fs.existsSync(guessPath) ? { ok: true, path: guessPath } : { ok: false, path: guessPath };
});

ipcMain.handle('open-external-path', async () => {
  const defaultPath = app.getPath('home');
  const selected = await dialog.showOpenDialog({
    title: '选择 Chrome 用户数据目录',
    defaultPath,
    properties: ['openDirectory']
  });
  if (selected.canceled || !selected.filePaths.length) return null;
  return selected.filePaths[0];
});

app.whenReady().then(() => {
  createLauncher();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});