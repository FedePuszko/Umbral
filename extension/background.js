importScripts('api.js');

async function check(tabId, url) {
  if (!url || !/^https?:/.test(url)) return;
  const r = await ask('/check', url);
  if (r && r.blocked) {
    chrome.tabs.update(tabId, { url: chrome.runtime.getURL('blocked.html') + '#' + encodeURIComponent(url) });
  }
}

async function checkActive() {
  for (const t of await chrome.tabs.query({ active: true })) check(t.id, t.url);
}

chrome.tabs.onUpdated.addListener((id, change) => { if (change.url) check(id, change.url); });
chrome.tabs.onActivated.addListener(async ({ tabId }) => check(tabId, (await chrome.tabs.get(tabId)).url));
// Vuelve a bloquear cuando vence un permiso o empieza un turno.
chrome.alarms.create('revisar', { periodInMinutes: 0.5 });
chrome.alarms.onAlarm.addListener(checkActive);
