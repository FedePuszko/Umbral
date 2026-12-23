'use strict';
const test = require('node:test');
const assert = require('node:assert');
const http = require('http');
const core = require('../src/core');
const server = require('../src/server');
const { createController } = require('../src/controller');

const at = (s) => new Date(s);

function setup({ rng } = {}) {
  let clock = at('2026-12-23T10:00:00').getTime();
  const state = core.defaultState();
  const log = [];
  let front = null;
  const win = { foreground: () => front, minimize: (h) => log.push('min ' + h), restore: (h) => log.push('restore ' + h) };
  const ui = { openChallenge: () => log.push('open'), closeChallenge: () => log.push('close'), changed() {} };
  const c = createController({ state, win, ui, persist() {}, now: () => new Date(clock), rng });
  return {
    c, state, log, focus: (exe) => { front = exe && { exe, hwnd: 1 }; },
    wait: (seconds) => { clock += seconds * 1000; }, now: () => new Date(clock),
  };
}

function solve(c) {
  const ch = c.pending.challenge;
  if (ch.items) return ch.items.map((i) => i.a);
  return 'necesito revisar un mensaje puntual del trabajo ahora mismo sin falta';
}

test('normaliza programas y protege los del sistema', () => {
  assert.equal(core.normalizeApp('C:\\Juegos\\Steam.EXE'), 'steam.exe');
  assert.equal(core.normalizeApp('discord'), 'discord.exe');
  assert.equal(core.normalizeApp('explorer.exe'), null);
  assert.equal(core.normalizeApp('  '), null);
});

test('normaliza dominios y matchea subdominios sin falsos positivos', () => {
  assert.equal(core.normalizeSite('https://www.YouTube.com/watch?v=1'), 'youtube.com');
  assert.equal(core.normalizeSite('no es un sitio'), null);
  const s = { sites: ['youtube.com'] };
  assert.equal(core.matchSite(s, 'https://m.youtube.com/x'), 'youtube.com');
  assert.equal(core.matchSite(s, 'https://notyoutube.com'), null);
  assert.equal(core.matchSite(s, 'https://youtube.com.evil.io'), null);
  assert.equal(core.matchSite(s, 'chrome://extensions'), null);
});

test('turnos, incluso cruzando la medianoche', () => {
  const night = { days: [3], from: '22:00', to: '02:00' }; // miércoles
  assert.ok(core.scheduleActive(night, at('2026-12-23T23:00:00')));
  assert.ok(core.scheduleActive(night, at('2026-12-24T01:00:00')));
  assert.ok(!core.scheduleActive(night, at('2026-12-23T01:00:00')));
  assert.ok(!core.scheduleActive(night, at('2026-12-24T02:00:00')));
  const st = { schedules: [{ days: [3], from: '10:00', to: '11:00' }] };
  assert.ok(core.startingSoon(st, at('2026-12-23T09:50:10')));
});

test('pases: tres por mes y se renuevan', () => {
  const s = core.defaultState();
  const d = at('2026-12-23T10:00:00');
  assert.ok(core.usePass(s, 'a', d) && core.usePass(s, 'a', d) && core.usePass(s, 'a', d));
  assert.equal(core.usePass(s, 'a', d), false);
  assert.equal(core.passesLeft(s, at('2027-01-01T00:00:00')), 3);
});

test('todos los desafíos generados tienen respuesta válida', () => {
  for (let level = 1; level <= 3; level++) {
    for (const type of ['math', 'sequence']) {
      for (let i = 0; i < 200; i++) {
        const c = core.makeChallenge(level, Math.random, type);
        assert.ok(core.checkAnswer(c, c.items.map((x) => String(x.a))));
        assert.ok(!core.checkAnswer(c, c.items.map((x) => x.a + 1)));
        assert.ok(!core.checkAnswer(c, c.items.map(() => '')));
      }
    }
  }
  assert.ok(!core.checkAnswer({ type: 'reason', minLength: 20 }, 'aaaaaaaaaaaaaaaaaaaaaaaaa'));
});

test('programa bloqueado: minimiza, pide desafío, desbloquea y vuelve a bloquear', () => {
  const t = setup();
  t.c.addApp('steam');
  t.focus('steam.exe');
  t.c.tick();
  assert.equal(t.c.pending, null, 'sin bloqueo activo no hace nada');
  t.c.setManual(true);
  t.c.tick();
  assert.deepEqual(t.log, ['min 1', 'open']);
  assert.equal(t.c.answer(solve(t.c), 5).ok, false, 'no acepta respuestas instantáneas');
  t.wait(60);
  assert.equal(t.c.answer(solve(t.c), 5).ok, true);
  assert.ok(t.log.includes('restore 1'));
  t.log.length = 0;
  t.c.tick();
  assert.deepEqual(t.log, [], 'durante el permiso no molesta');
  t.wait(5 * 60 + 1);
  t.c.tick();
  assert.deepEqual(t.log, ['min 1', 'open']);
  t.c.desist();
  const today = core.dayStats(t.state, t.now());
  assert.deepEqual([today.attempts, today.unlocked, today.desisted], [2, 1, 1]);
});

test('con el bloqueo activo, aflojar las reglas pide desafío', () => {
  const t = setup();
  t.c.addApp('steam');
  t.c.setManual(true);
  assert.equal(t.c.removeApp('steam.exe').challenge, true);
  assert.deepEqual(t.state.apps, ['steam.exe']);
  assert.equal(t.c.emergency().ok, false, 'los pases no sirven para cambiar reglas');
  t.wait(60);
  t.c.answer(solve(t.c));
  assert.deepEqual(t.state.apps, []);
});

test('foco: bloquea sitios y termina solo', () => {
  const t = setup();
  t.c.addSite('reddit.com');
  t.c.startFocus(25);
  assert.equal(t.c.checkSite('https://old.reddit.com/').blocked, true);
  t.c.requestSite('https://old.reddit.com/');
  assert.equal(t.c.pending.target, 'reddit.com');
  assert.equal(t.c.emergency().ok, true);
  assert.equal(t.c.checkSite('https://reddit.com/').blocked, false);
  t.wait(26 * 60);
  assert.equal(t.c.view().reason, null);
});

test('el servidor local rechaza pedidos sin el encabezado', async () => {
  const s = server.start({ '/check': (url) => ({ url }) }, 0);
  await new Promise((r) => s.once('listening', r));
  const post = (headers) => new Promise((resolve) => {
    const req = http.request({ host: '127.0.0.1', port: s.address().port, path: '/check', method: 'POST', headers }, (res) => {
      res.resume();
      resolve(res.statusCode);
    });
    req.end(JSON.stringify({ url: 'https://a.com' }));
  });
  assert.equal(await post({}), 403);
  assert.equal(await post({ 'x-umbral': '1', host: 'evil.com' }), 403);
  assert.equal(await post({ 'x-umbral': '1' }), 200);
  s.close();
});
