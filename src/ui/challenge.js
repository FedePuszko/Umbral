'use strict';
const $ = (id) => document.getElementById(id);
const api = window.umbral.call;

function el(tag, text, props = {}) {
  const e = Object.assign(document.createElement(tag), props);
  if (text != null) e.textContent = text;
  return e;
}

async function intro() {
  const v = await api('challengeView');
  if (!v) return;
  const guard = v.kind === 'guard';
  $('title').textContent = guard ? `¿Querés ${v.label}?` : `¿Seguro que querés entrar a ${v.label}?`;
  $('subtitle').textContent = guard ? 'El bloqueo está activo, así que primero va un desafío.' : 'Tilo te pregunta antes de abrir la puerta.';
  $('desist').textContent = guard ? 'Dejar todo como está' : 'Mejor no entro';
  $('emergency').hidden = guard || !v.passesLeft;
  $('emergency').textContent = `Es urgente: usar un pase (quedan ${v.passesLeft})`;
}

// Botones de envío, habilitados recién cuando pasa el tiempo mínimo.
function buttons(view, read) {
  const options = view.kind === 'guard' ? [[0, 'Confirmar']] : [[5, '5 min'], [10, '10 min'], [15, '15 min']];
  const all = options.map(([minutes, label]) => el('button', label, {
    onclick: async () => {
      const r = await api('answer', read(), minutes);
      if (!r.ok) $('msg').textContent = r.message || '';
    },
  }));
  $('grant').replaceChildren(...(view.kind === 'guard' ? all : [el('span', 'Entrar por', { className: 'mute' }), ...all]));
  all.forEach((b) => { b.disabled = true; });
  setTimeout(() => all.forEach((b) => { b.disabled = false; }), view.waitSeconds * 1000 + 100);
}

function breathe(cycles) {
  const text = el('h3', ''), ball = el('div', null, { className: 'ball' });
  $('body').replaceChildren(text, ball);
  const phases = [['Inhalá', 1], ['Sostené', 1], ['Exhalá', 0.55]];
  let i = 0;
  const step = () => {
    if (i >= cycles * phases.length) { text.textContent = 'Listo. ¿Todavía querés entrar?'; return; }
    const [name, scale] = phases[i % phases.length];
    text.textContent = name;
    ball.style.transform = `scale(${scale})`;
    i += 1;
    setTimeout(step, 4000);
  };
  setTimeout(step, 50);
}

async function start() {
  const view = await api('startChallenge');
  if (!view) return;
  $('intro').hidden = true;
  $('play').hidden = false;
  const c = view.challenge;
  let read = () => null;
  if (c.type === 'breathe') {
    $('subtitle').textContent = 'Respirá conmigo.';
    breathe(c.cycles);
  } else if (c.type === 'reason') {
    $('subtitle').textContent = `¿Para qué vas a entrar? Al menos ${c.minLength} caracteres.`;
    const area = el('textarea', null, { maxLength: 300 });
    area.setAttribute('aria-label', 'Motivo');
    $('body').replaceChildren(area);
    area.focus();
    read = () => area.value;
  } else {
    $('subtitle').textContent = c.type === 'math' ? 'Resolvé las cuentas.' : '¿Qué número sigue?';
    const inputs = c.questions.map((q) => el('input', null, { inputMode: 'numeric', ariaLabel: q }));
    $('body').replaceChildren(...c.questions.map((q, i) => {
      const row = el('div', null, { className: 'q' });
      row.append(el('span', q), inputs[i]);
      return row;
    }));
    inputs[0].focus();
    read = () => inputs.map((i) => i.value);
  }
  buttons(view, read);
}

$('start').onclick = start;
$('desist').onclick = () => api('desist');
$('give-up').onclick = () => api('desist');
$('emergency').onclick = () => api('emergency');
intro();
