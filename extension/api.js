// Habla solo con la app Umbral en esta PC.
async function ask(path, url) {
  try {
    const r = await fetch('http://127.0.0.1:47615' + path, {
      method: 'POST', headers: { 'x-umbral': '1' }, body: JSON.stringify({ url }),
    });
    return r.ok ? await r.json() : null;
  } catch {
    return null; // Si la app está cerrada no se bloquea nada.
  }
}
