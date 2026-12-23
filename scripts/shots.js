// Prueba de punta a punta con Electron real y ventanas simuladas; guarda capturas.
process.env.UMBRAL_HARNESS = '1';
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const main = require('../src/main');

const out = path.join(__dirname, '..', 'shots');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const errors = [];
app.on('window-all-closed', () => {});
app.on('web-contents-created', (_e, wc) => {
  wc.on('console-message', (e) => { if ((e.level === 'error' || e.level === 'warning') && !e.message.includes('Electron Security Warning')) errors.push(e.message); });
});

app.whenReady().then(async () => {
  fs.mkdirSync(out, { recursive: true });
  const icon = new BrowserWindow({ width: 512, height: 512, show: false, frame: false, transparent: true, useContentSize: true });
  await icon.loadFile(path.join(__dirname, '..', 'src', 'ui', 'owl.svg'));
  await sleep(500);
  const png = (await icon.webContents.capturePage()).resize({ width: 256, height: 256 }).toPNG();
  for (const f of ['src/ui/icon.png', 'extension/icon.png', 'build/icon.png']) fs.writeFileSync(path.join(__dirname, '..', f), png);
  icon.destroy();

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'umbral-'));
  let front = null;
  const win = { foreground: () => front, minimize() {}, restore() {} };
  const { controller, state } = main.init({ win, stateFile: path.join(dir, 's.json'), port: 0 });
  controller.addApp('steam'); controller.addApp('discord');
  controller.addSite('youtube.com'); controller.addSite('instagram.com');
  controller.addSchedule({ from: '09:00', to: '13:00', days: [1, 2, 3, 4, 5] });
  for (let i = 6; i >= 1; i--) {
    const d = new Date(Date.now() - i * 86400000);
    const k = require('../src/core').dayKey(d);
    state.days[k] = { attempts: 4 + (i * 5) % 9, desisted: 2 + i % 4, unlocked: 1, passes: 0 };
  }
  state.reasons.push({ at: Date.now(), label: 'discord', text: 'Coordinar la partida de esta noche' });
  controller.setManual(true);
  for (const e of ['code.exe', 'chrome.exe', 'spotify.exe']) { front = { exe: e, hwnd: 1 }; controller.tick(); }

  const shot = async (w, name) => { await sleep(700); console.log('captura', name); fs.writeFileSync(path.join(out, name), (await w.webContents.capturePage()).toPNG()); console.log('lista', name); };
  const windows = () => BrowserWindow.getAllWindows();
  const check = (ok, label) => { console.log((ok ? 'OK   ' : 'FALLA ') + label); if (!ok) process.exitCode = 1; };

  main.showDashboard();
  await sleep(1200);
  const dash = windows()[0];
  await shot(dash, 'panel.png');

  const { clipboard } = require('electron');
  await dash.webContents.executeJavaScript("[...document.querySelectorAll('#common button')].find((b) => b.textContent === 'reddit.com').click()");
  await sleep(500);
  check(state.sites.includes('reddit.com'), 'un sitio común se agrega con un clic');
  await clipboard.writeText('https://www.twitch.tv/algo');
  await dash.webContents.executeJavaScript("document.getElementById('paste-site').click()");
  await sleep(500);
  check(state.sites.includes('twitch.tv'), 'pegar agrega el sitio copiado');
  await shot(dash, 'panel.png');

  dash.focus(); dash.webContents.focus();
  for (const id of ['app', 'site']) {
    await dash.webContents.executeJavaScript(`document.getElementById('${id}').value = ''; document.getElementById('${id}').focus()`);
    for (const k of 'abc') for (const type of ['keyDown', 'char', 'keyUp']) dash.webContents.sendInputEvent({ type, keyCode: k });
    await sleep(500);
    const v = await dash.webContents.executeJavaScript(`document.getElementById('${id}').value`);
    check(v === 'abc', `se puede escribir en el campo ${id} (quedó "${v}")`);
    await dash.webContents.executeJavaScript(`document.getElementById('${id}').value = ''`);
  }

  front = { exe: 'steam.exe', hwnd: 2 }; controller.tick();
  await sleep(1200);
  const ch = windows().find((w) => w !== dash);
  check(Boolean(ch), 'al abrir un programa bloqueado aparece el desafío');
  await shot(ch, 'aviso.png');
  Object.assign(controller.pending.challenge, require('../src/core').makeChallenge(2, Math.random, 'math'));
  await ch.webContents.executeJavaScript("document.getElementById('start').click()");
  await sleep(3500);
  const answers = controller.pending.challenge.items.map((i) => i.a);
  // Responde solo con el teclado en pantalla.
  await ch.webContents.executeJavaScript(`{ const press = (t) => [...document.querySelectorAll('.keypad button')].find((b) => b.textContent === t).click();
    ${JSON.stringify(answers)}.forEach((a, i) => { document.querySelectorAll('.q input')[i].focus(); String(a).split('').forEach(press); }); }`);
  await shot(ch, 'desafio.png');
  await ch.webContents.executeJavaScript("[...document.querySelectorAll('#grant button')][0].click()");
  await sleep(800);
  check(windows().length === 1, 'al resolverlo se cierra la ventana');
  check(state.grants['steam.exe'] > Date.now(), 'queda un permiso temporal');

  front = { exe: 'discord.exe', hwnd: 3 }; controller.tick();
  await sleep(1000);
  windows().find((w) => w !== dash).close();
  await sleep(800);
  check(controller.pending === null, 'cerrar la ventana cuenta como desistir');
  check(errors.length === 0, 'sin errores en la consola ' + errors.join(' | '));
  app.exit(process.exitCode || 0);
});
