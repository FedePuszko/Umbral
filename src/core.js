'use strict';
// Lógica pura de Umbral: sin Electron ni Windows, para poder probarla sola.

const PASSES_PER_MONTH = 3;
const PASS_MINUTES = 10;
// Procesos que nunca se bloquean: bloquearlos dejaría la PC inutilizable.
const PROTECTED = new Set([
  'umbral.exe', 'electron.exe', 'explorer.exe', 'taskmgr.exe', 'systemsettings.exe',
  'applicationframehost.exe', 'searchhost.exe', 'startmenuexperiencehost.exe',
  'shellexperiencehost.exe', 'lockapp.exe', 'winlogon.exe', 'csrss.exe', 'dwm.exe',
]);

const pad = (n) => String(n).padStart(2, '0');
const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const monthKey = (d) => dayKey(d).slice(0, 7);

function defaultState() {
  return {
    apps: [], sites: [], schedules: [],
    manual: false, focusUntil: 0,
    grants: {}, passes: {}, days: {}, reasons: [],
    autostart: false,
  };
}

function normalizeApp(input) {
  let s = String(input || '').trim().toLowerCase();
  s = s.split(/[\\/]/).pop();
  if (!s) return null;
  if (!s.endsWith('.exe')) s += '.exe';
  return PROTECTED.has(s) ? null : s;
}

function normalizeSite(input) {
  let s = String(input || '').trim().toLowerCase();
  if (!s) return null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//.test(s)) s = 'http://' + s;
  let host;
  try { host = new URL(s).hostname; } catch { return null; }
  host = host.replace(/^www\./, '').replace(/\.$/, '');
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host) ? host : null;
}

function matchSite(state, url) {
  let u;
  try { u = new URL(url); } catch { return null; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
  const host = u.hostname.toLowerCase().replace(/\.$/, '');
  return state.sites.find((s) => host === s || host.endsWith('.' + s)) || null;
}

const toMinutes = (hhmm) => {
  const [h, m] = String(hhmm).split(':').map(Number);
  return h * 60 + m;
};

// days: 0 = domingo … 6 = sábado. Un turno puede cruzar la medianoche.
function scheduleActive(s, now) {
  const t = now.getHours() * 60 + now.getMinutes();
  const from = toMinutes(s.from), to = toMinutes(s.to);
  const today = now.getDay(), yesterday = (today + 6) % 7;
  if (from === to) return false;
  if (from < to) return s.days.includes(today) && t >= from && t < to;
  return (s.days.includes(today) && t >= from) || (s.days.includes(yesterday) && t < to);
}

// Devuelve el turno que empieza dentro de exactamente `lead` minutos.
function startingSoon(state, now, lead = 10) {
  const later = new Date(now.getTime() + lead * 60000);
  const t = later.getHours() * 60 + later.getMinutes();
  return state.schedules.find((s) => toMinutes(s.from) === t && s.days.includes(later.getDay())) || null;
}

function blockingReason(state, now) {
  if (state.focusUntil > now.getTime()) return 'foco';
  if (state.schedules.some((s) => scheduleActive(s, now))) return 'turno';
  return state.manual ? 'manual' : null;
}

const grantActive = (state, target, now) => (state.grants[target] || 0) > now.getTime();

function shouldBlock(state, target, now) {
  return Boolean(blockingReason(state, now)) && !grantActive(state, target, now);
}

function dayStats(state, now) {
  const k = dayKey(now);
  state.days[k] ||= { attempts: 0, desisted: 0, unlocked: 0, passes: 0 };
  return state.days[k];
}

function record(state, event, now) {
  dayStats(state, now)[event] += 1;
}

function grant(state, target, minutes, now) {
  state.grants[target] = now.getTime() + minutes * 60000;
}

const passesLeft = (state, now) => Math.max(0, PASSES_PER_MONTH - (state.passes[monthKey(now)] || 0));

function usePass(state, target, now) {
  if (passesLeft(state, now) === 0) return false;
  const k = monthKey(now);
  state.passes[k] = (state.passes[k] || 0) + 1;
  record(state, 'passes', now);
  grant(state, target, PASS_MINUTES, now);
  return true;
}

// Cada desbloqueo del día sube la dificultad (1 a 3).
const difficulty = (state, now) => Math.min(3, 1 + Math.floor(dayStats(state, now).unlocked / 2));

function makeChallenge(level, rng = Math.random, forced) {
  const int = (a, b) => a + Math.floor(rng() * (b - a + 1));
  const type = forced || ['breathe', 'reason', 'math', 'sequence'][int(0, 3)];
  if (type === 'breathe') return { type, cycles: level + 1 };
  if (type === 'reason') return { type, minLength: 20 * level };
  if (type === 'math') {
    const items = Array.from({ length: level + 1 }, () => {
      const a = int(12, 20 + level * 20), b = int(3, 9 + level * 3);
      return rng() < 0.5 ? { q: `${a} × ${b}`, a: a * b } : { q: `${a * b} − ${a}`, a: a * b - a };
    });
    return { type, items };
  }
  const items = Array.from({ length: level }, () => {
    const start = int(2, 15), step = int(3, 6 + level * 2), grow = level > 1 ? int(1, level) : 0;
    const seq = [start];
    for (let i = 0; i < 4; i++) seq.push(seq[i] + step + grow * i);
    return { q: `${seq.slice(0, 4).join(', ')}, …`, a: seq[4] };
  });
  return { type: 'sequence', items };
}

function checkAnswer(challenge, answer) {
  if (challenge.type === 'breathe') return true; // el tiempo se controla aparte
  if (challenge.type === 'reason') {
    const text = String(answer || '').trim();
    return text.length >= challenge.minLength && new Set(text.toLowerCase().replace(/\s/g, '')).size >= 6;
  }
  return Array.isArray(answer) && answer.length === challenge.items.length &&
    challenge.items.every((it, i) => String(answer[i]).trim() !== '' && Number(answer[i]) === it.a);
}

// Segundos mínimos antes de aceptar la respuesta.
const minSeconds = (c) => (c.type === 'breathe' ? c.cycles * 12 : 3);

function publicChallenge(c) {
  if (c.items) return { type: c.type, questions: c.items.map((i) => i.q) };
  return { ...c };
}

function prune(state, now) {
  for (const [k, v] of Object.entries(state.grants)) if (v <= now.getTime()) delete state.grants[k];
  const limit = dayKey(new Date(now.getTime() - 60 * 86400000));
  for (const k of Object.keys(state.days)) if (k < limit) delete state.days[k];
  state.reasons = state.reasons.slice(-30);
}

module.exports = {
  PASSES_PER_MONTH, PASS_MINUTES, PROTECTED, dayKey, defaultState, normalizeApp, normalizeSite,
  matchSite, scheduleActive, startingSoon, blockingReason, grantActive, shouldBlock, dayStats,
  record, grant, passesLeft, usePass, difficulty, makeChallenge, checkAnswer, minSeconds,
  publicChallenge, prune,
};
