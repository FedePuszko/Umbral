'use strict';
// Une la lógica con las acciones de la app. No depende de Electron.
const core = require('./core');

// ui: { openChallenge(), closeChallenge(), changed() }
function createController({ state, win, ui, persist, now = () => new Date(), rng = Math.random }) {
  let pending = null; // desafío en curso
  const recent = [];

  const commit = () => { persist(); ui.changed(); };

  function begin(request) {
    if (pending) {
      // Volver a intentar lo mismo trae la ventana al frente, sin cambiar de desafío.
      ui.openChallenge();
      return;
    }
    const level = core.difficulty(state, now());
    pending = { ...request, challenge: core.makeChallenge(level, rng), startedAt: now().getTime() };
    if (request.kind !== 'guard') core.record(state, 'attempts', now());
    ui.openChallenge();
    commit();
  }

  function finish() {
    pending = null;
    ui.closeChallenge();
    commit();
  }

  function unlock(minutes) {
    const p = pending;
    core.grant(state, p.target, minutes, now());
    core.record(state, 'unlocked', now());
    finish();
    if (p.hwnd) win.restore(p.hwnd);
  }

  // Acciones que debilitan el bloqueo: con el bloqueo activo piden desafío.
  function guarded(label, action) {
    if (!core.blockingReason(state, now())) { action(); commit(); return { ok: true }; }
    if (pending) { ui.openChallenge(); return { ok: false, challenge: true }; }
    begin({ kind: 'guard', label, action });
    return { ok: false, challenge: true };
  }

  return {
    get pending() { return pending; },

    tick() {
      const front = win.foreground();
      if (!front) return;
      const { exe, hwnd } = front;
      if (!core.PROTECTED.has(exe) && recent[0] !== exe) {
        const i = recent.indexOf(exe);
        if (i >= 0) recent.splice(i, 1);
        recent.unshift(exe);
        recent.length = Math.min(recent.length, 12);
        ui.changed();
      }
      if (!state.apps.includes(exe) || !core.shouldBlock(state, exe, now())) return;
      win.minimize(hwnd);
      if (pending && pending.target === exe) pending.hwnd = hwnd;
      begin({ kind: 'app', target: exe, label: exe.replace(/\.exe$/, ''), hwnd });
    },

    checkSite(url) {
      const site = core.matchSite(state, url);
      return { blocked: Boolean(site) && core.shouldBlock(state, site, now()) };
    },

    requestSite(url) {
      const site = core.matchSite(state, url);
      if (site && core.shouldBlock(state, site, now())) begin({ kind: 'site', target: site, label: site });
      return { ok: true };
    },

    challengeView() {
      if (!pending) return null;
      return {
        kind: pending.kind, label: pending.label,
        challenge: core.publicChallenge(pending.challenge),
        waitSeconds: Math.max(0, core.minSeconds(pending.challenge) - (now().getTime() - pending.startedAt) / 1000),
        passesLeft: core.passesLeft(state, now()),
      };
    },

    // El cronómetro empieza cuando la persona acepta hacer el desafío.
    startChallenge() {
      if (pending) pending.startedAt = now().getTime();
      return this.challengeView();
    },

    desist() {
      if (!pending) return;
      if (pending.kind !== 'guard') core.record(state, 'desisted', now());
      finish();
    },

    answer(value, minutes) {
      if (!pending) return { ok: false };
      const elapsed = (now().getTime() - pending.startedAt) / 1000;
      if (elapsed < core.minSeconds(pending.challenge)) return { ok: false, message: 'Todavía falta un poco.' };
      if (!core.checkAnswer(pending.challenge, value)) {
        return { ok: false, message: pending.challenge.type === 'reason' ? 'Contame un poco más.' : 'No es correcto. Probá de nuevo.' };
      }
      if (pending.challenge.type === 'reason') {
        state.reasons.push({ at: now().getTime(), label: pending.label, text: String(value).trim().slice(0, 300) });
      }
      if (pending.kind === 'guard') {
        const { action } = pending;
        action();
        finish();
      } else {
        unlock([5, 10, 15].includes(minutes) ? minutes : 5);
      }
      return { ok: true };
    },

    emergency() {
      if (!pending || pending.kind === 'guard' || !core.usePass(state, pending.target, now())) return { ok: false };
      const { hwnd } = pending;
      finish();
      if (hwnd) win.restore(hwnd);
      return { ok: true };
    },

    // Cambios pedidos desde el panel.
    addApp(name) {
      const exe = core.normalizeApp(name);
      if (!exe) return { ok: false, message: 'Ese programa no se puede bloquear.' };
      if (!state.apps.includes(exe)) state.apps.push(exe);
      commit();
      return { ok: true };
    },
    addSite(input) {
      const host = core.normalizeSite(input);
      if (!host) return { ok: false, message: 'Escribí un dominio, por ejemplo youtube.com' };
      if (!state.sites.includes(host)) state.sites.push(host);
      commit();
      return { ok: true };
    },
    removeApp: (name) => guarded(`quitar ${name}`, () => { state.apps = state.apps.filter((a) => a !== name); }),
    removeSite: (name) => guarded(`quitar ${name}`, () => { state.sites = state.sites.filter((a) => a !== name); }),
    addSchedule({ from, to, days }) {
      const time = /^([01]\d|2[0-3]):[0-5]\d$/;
      if (!time.test(from) || !time.test(to) || from === to || !Array.isArray(days) || !days.length) {
        return { ok: false, message: 'Elegí al menos un día y dos horarios distintos.' };
      }
      state.schedules.push({ id: now().getTime(), from, to, days });
      commit();
      return { ok: true };
    },
    removeSchedule: (id) => guarded('borrar un turno', () => { state.schedules = state.schedules.filter((s) => s.id !== id); }),
    setManual(on) {
      if (on) { state.manual = true; state.grants = {}; commit(); return { ok: true }; }
      return guarded('apagar el bloqueo', () => { state.manual = false; });
    },
    startFocus(minutes) {
      const m = Math.min(180, Math.max(1, Math.round(Number(minutes) || 25)));
      if (state.focusUntil > now().getTime()) return { ok: false, message: 'Ya hay una sesión de foco.' };
      state.focusUntil = now().getTime() + m * 60000;
      state.grants = {};
      commit();
      return { ok: true };
    },
    stopFocus: () => guarded('cortar la sesión de foco', () => { state.focusUntil = 0; }),
    requestQuit: (quit) => guarded('cerrar Umbral', quit),
    setAutostart(on) { state.autostart = Boolean(on); commit(); return { ok: true }; },

    view() {
      const t = now();
      const week = Array.from({ length: 7 }, (_, i) => {
        const d = new Date(t.getFullYear(), t.getMonth(), t.getDate() - 6 + i);
        const s = state.days[core.dayKey(d)] || { attempts: 0, desisted: 0 };
        return { day: d.getDay(), attempts: s.attempts, desisted: s.desisted };
      });
      return {
        apps: state.apps, sites: state.sites, schedules: state.schedules, manual: state.manual,
        focusLeft: Math.max(0, state.focusUntil - t.getTime()),
        reason: core.blockingReason(state, t),
        today: { ...core.dayStats(state, t) }, week,
        passesLeft: core.passesLeft(state, t),
        reasons: state.reasons.slice(-5).reverse(),
        recent: recent.filter((e) => !state.apps.includes(e)),
        autostart: state.autostart,
      };
    },
  };
}

module.exports = { createController };
