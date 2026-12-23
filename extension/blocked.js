let target = '';
try { target = new URL(decodeURIComponent(location.hash.slice(1))).href; } catch {}
const safe = /^https?:/.test(target);
document.getElementById('site').textContent = safe ? new URL(target).hostname : '';
document.getElementById('go').onclick = () => safe && ask('/challenge', target);
setInterval(async () => {
  if (!safe) return;
  const r = await ask('/check', target);
  if (r && !r.blocked) location.replace(target);
}, 1500);
