'use strict';
const $ = (id) => document.getElementById(id);
const api = window.umbral.call;
const COMMON = ['youtube.com', 'instagram.com', 'facebook.com', 'tiktok.com', 'x.com', 'reddit.com',
  'netflix.com', 'twitch.tv', 'web.whatsapp.com'];
const DAY = ['D', 'L', 'M', 'X', 'J', 'V', 'S'];
const DAY_NAMES = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];

function el(tag, text, props = {}) {
  const e = Object.assign(document.createElement(tag), props);
  if (text != null) e.textContent = text;
  return e;
}

function list(id, items, label, onRemove, empty) {
  $(id).replaceChildren(...(items.length ? items.map((item) => {
    const li = el('li');
    li.append(el('span', label(item)));
    if (onRemove) li.append(el('button', 'Quitar', { onclick: () => onRemove(item) }));
    return li;
  }) : [el('li', empty, { className: 'mute' })]));
}

async function send(msgId, name, ...args) {
  const r = await api(name, ...args);
  if (msgId) $(msgId).textContent = r && r.message ? r.message : '';
  await render();
  return r;
}

let view;
async function render() {
  view = await api('view');
  const labels = { foco: `Foco: quedan ${Math.ceil(view.focusLeft / 60000)} min`, turno: 'Turno activo', manual: 'Bloqueo activo' };
  $('status').textContent = view.reason ? labels[view.reason] : 'Sin bloqueo';
  $('status').className = 'pill' + (view.reason ? ' on' : '');
  $('manual').textContent = view.manual ? 'Apagar bloqueo' : 'Bloquear ahora';
  $('stop').hidden = !view.focusLeft;
  $('focus').disabled = Boolean(view.focusLeft);
  $('attempts').textContent = view.today.attempts;
  $('desisted').textContent = view.today.desisted;
  $('passes').textContent = view.passesLeft;
  const max = Math.max(1, ...view.week.map((d) => d.attempts));
  $('chart').replaceChildren(...view.week.map((d) => {
    const col = el('div'), bar = el('i'), good = el('u');
    bar.style.height = `${2 + (d.attempts / max) * 68}px`;
    good.style.height = d.attempts ? `${(d.desisted / d.attempts) * 100}%` : '0';
    bar.title = `${d.attempts} intentos, ${d.desisted} desistidos`;
    bar.append(good);
    col.append(bar, el('span', DAY[d.day]));
    return col;
  }));
  list('apps', view.apps, (a) => a, (a) => send('msg-app', 'removeApp', a), 'Todavía no hay programas.');
  list('sites', view.sites, (s) => s, (s) => send('msg-site', 'removeSite', s), 'Todavía no hay sitios.');
  list('schedules', view.schedules, (s) => `${s.days.map((d) => DAY[d]).join(' ')} · ${s.from} a ${s.to}`,
    (s) => send('msg-schedule', 'removeSchedule', s.id), 'Sin turnos.');
  list('reasons', view.reasons, (r) => `${r.label}: ${r.text}`, null, 'Nada todavía.');
  $('recent-label').hidden = !view.recent.length;
  $('recent').replaceChildren(...view.recent.slice(0, 6).map((e) => el('button', e, { onclick: () => send('msg-app', 'addApp', e) })));
  $('common').replaceChildren(...COMMON.filter((s) => !view.sites.includes(s))
    .map((s) => el('button', s, { onclick: () => send('msg-site', 'addSite', s) })));
  $('autostart').checked = view.autostart;
}

async function addFrom(input, msg, name) {
  const r = await send(msg, name, $(input).value);
  if (r.ok) $(input).value = '';
}

for (const d of [1, 2, 3, 4, 5, 6, 0]) {
  const label = el('label', null, { title: DAY_NAMES[d] });
  label.append(el('input', null, { type: 'checkbox', value: d, checked: d >= 1 && d <= 5 }), el('span', DAY[d]));
  $('days').append(label);
}
$('add-app').onclick = () => addFrom('app', 'msg-app', 'addApp');
$('add-site').onclick = () => addFrom('site', 'msg-site', 'addSite');
$('app').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('add-app').click(); });
$('site').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('add-site').click(); });
$('paste-site').onclick = () => send('msg-site', 'pasteSite');
$('pick').onclick = () => send('msg-app', 'pickApp');
$('manual').onclick = () => send(null, 'setManual', !view.manual);
$('focus').onclick = () => send('msg-focus', 'startFocus', $('minutes').value);
$('stop').onclick = () => send('msg-focus', 'stopFocus');
$('add-schedule').onclick = () => send('msg-schedule', 'addSchedule', {
  from: $('from').value, to: $('to').value,
  days: [...$('days').querySelectorAll('input:checked')].map((i) => Number(i.value)),
});
$('autostart').onchange = (e) => send(null, 'setAutostart', e.target.checked);
api('extensionPath').then((p) => { $('ext').textContent = p; });
window.umbral.onChange(render);
setInterval(render, 5000);
render();
