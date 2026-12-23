'use strict';
const path = require('path');
const { app, BrowserWindow, Tray, Menu, ipcMain, dialog, Notification, nativeImage, clipboard } = require('electron');
const core = require('./core');
const store = require('./store');
const server = require('./server');
const { createController } = require('./controller');

let dashboard = null;
let challengeWin = null;
let tray = null;
let quitting = false;
let controller = null;

const icon = () => nativeImage.createFromPath(path.join(__dirname, 'ui', 'icon.png'));

function makeWindow(file, options) {
  const w = new BrowserWindow({
    icon: icon(), backgroundColor: '#14171f', autoHideMenuBar: true, show: false, ...options,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true },
  });
  w.removeMenu();
  w.loadFile(path.join(__dirname, 'ui', file));
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  w.webContents.on('will-navigate', (e) => e.preventDefault());
  return w;
}

function showDashboard() {
  if (!dashboard || dashboard.isDestroyed()) {
    dashboard = makeWindow('index.html', { width: 980, height: 720, minWidth: 760, minHeight: 560, title: 'Umbral' });
    dashboard.on('close', (e) => { if (!quitting) { e.preventDefault(); dashboard.hide(); } });
    dashboard.once('ready-to-show', () => dashboard.show());
    return;
  }
  dashboard.show();
  dashboard.focus();
}

const ui = {
  openChallenge() {
    if (challengeWin && !challengeWin.isDestroyed()) {
      challengeWin.show();
      challengeWin.focus();
      return;
    }
    challengeWin = makeWindow('challenge.html', {
      width: 520, height: 640, resizable: false, alwaysOnTop: true, center: true, title: 'Umbral',
      minimizable: false, maximizable: false,
    });
    challengeWin.setAlwaysOnTop(true, 'screen-saver');
    challengeWin.once('ready-to-show', () => { challengeWin.show(); challengeWin.focus(); });
    // Cerrar la ventana equivale a desistir.
    challengeWin.on('closed', () => { challengeWin = null; if (!quitting) controller.desist(); });
  },
  closeChallenge() {
    const w = challengeWin;
    challengeWin = null;
    if (w && !w.isDestroyed()) { w.removeAllListeners('closed'); w.destroy(); }
  },
  changed() {
    for (const w of [dashboard]) if (w && !w.isDestroyed()) w.webContents.send('changed');
  },
};

function quit() {
  quitting = true;
  app.quit();
}

function init({ win, stateFile, port }) {
  const state = store.load(stateFile);
  const persist = () => { core.prune(state, new Date()); store.save(stateFile, state); };
  controller = createController({ state, win, ui, persist });

  const actions = [
    'view', 'addApp', 'addSite', 'removeApp', 'removeSite', 'addSchedule', 'removeSchedule',
    'setManual', 'startFocus', 'stopFocus', 'challengeView', 'startChallenge', 'desist',
    'answer', 'emergency',
  ];
  ipcMain.handle('umbral', async (_e, name, ...args) => {
    if (actions.includes(name)) return controller[name](...args);
    if (name === 'pickApp') {
      const r = await dialog.showOpenDialog(dashboard, {
        title: 'Elegí el programa a bloquear', properties: ['openFile'],
        filters: [{ name: 'Programas', extensions: ['exe'] }],
      });
      return r.canceled ? { ok: true } : controller.addApp(r.filePaths[0]);
    }
    if (name === 'pasteSite') return controller.addSite((await clipboard.readText()).slice(0, 2000));
    if (name === 'setAutostart') {
      app.setLoginItemSettings({ openAtLogin: Boolean(args[0]), args: ['--hidden'] });
      return controller.setAutostart(args[0]);
    }
    if (name === 'extensionPath') return extensionPath();
    return { ok: false };
  });

  const httpServer = server.start({
    '/check': (url) => controller.checkSite(url),
    '/challenge': (url) => controller.requestSite(url),
  }, port);
  return { controller, state, httpServer };
}

const extensionPath = () =>
  app.isPackaged ? path.join(process.resourcesPath, 'extension') : path.join(__dirname, '..', 'extension');

function run() {
  if (!app.requestSingleInstanceLock()) return app.quit();
  app.setAppUserModelId('com.fedepuszko.umbral');
  app.on('second-instance', showDashboard);
  app.on('window-all-closed', () => {});
  app.on('before-quit', () => { quitting = true; });

  app.whenReady().then(() => {
    let win;
    try {
      win = require('./win32').create();
    } catch (e) {
      dialog.showErrorBox('Umbral', 'No se pudo acceder a las ventanas de Windows, así que los programas no se van a bloquear.\n\n' + e.message);
      win = { foreground: () => null, minimize() {}, restore() {} };
    }
    const { state } = init({ win, stateFile: path.join(app.getPath('userData'), 'umbral.json') });

    tray = new Tray(icon().resize({ width: 16, height: 16 }));
    tray.setToolTip('Umbral');
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: 'Abrir Umbral', click: showDashboard },
      { type: 'separator' },
      { label: 'Salir', click: () => controller.requestQuit(quit) },
    ]));
    tray.on('click', showDashboard);

    let warned = '';
    setInterval(() => {
      try { controller.tick(); } catch (e) { console.error(e); }
      const now = new Date();
      const soon = core.startingSoon(state, now);
      const stamp = soon && `${soon.id}-${core.dayKey(now)}`;
      if (soon && warned !== stamp) {
        warned = stamp;
        new Notification({ title: 'Umbral', body: `En 10 minutos empieza un turno (${soon.from} a ${soon.to}).` }).show();
      }
    }, 700);

    if (!process.argv.includes('--hidden')) showDashboard();
  });
}

module.exports = { init, showDashboard, ui };
if (!process.env.UMBRAL_HARNESS) run();
