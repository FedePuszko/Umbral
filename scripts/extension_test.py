# Carga la extensión en Chromium y la prueba contra el servidor y la lógica reales.
import subprocess, tempfile, time, pathlib
from playwright.sync_api import sync_playwright

root = pathlib.Path(__file__).resolve().parent.parent
helper = """
const core=require('./src/core'),server=require('./src/server'),{createController}=require('./src/controller');
const state=core.defaultState();let shift=0;
const c=createController({state,win:{foreground:()=>null},ui:{openChallenge(){},closeChallenge(){},changed(){}},persist(){},now:()=>new Date(Date.now()+shift),rng:()=>0.6});
c.addSite('example.com');c.setManual(true);
server.start({'/check':u=>c.checkSite(u),'/challenge':u=>c.requestSite(u)});
setInterval(()=>{if(c.pending){shift+=120000;const r=c.answer(c.pending.challenge.items?c.pending.challenge.items.map(i=>i.a):'necesito revisar algo puntual del trabajo ahora mismo sin falta',15);console.log('respuesta',r.ok)}},1000);
"""
srv = subprocess.Popen(['node', '-e', helper], cwd=root)
try:
    time.sleep(1)
    with sync_playwright() as p:
        ext = str(root / 'extension')
        ctx = p.chromium.launch_persistent_context(tempfile.mkdtemp(), channel='chromium', headless=True,
            args=[f'--disable-extensions-except={ext}', f'--load-extension={ext}'])
        ctx.route('https://example.com/**', lambda r: r.fulfill(body='<h1>sitio real</h1>', content_type='text/html'))
        if not ctx.service_workers:
            ctx.wait_for_event('serviceworker')
        page = ctx.new_page()
        page.goto('https://example.com/pagina')
        page.wait_for_url('chrome-extension://**/blocked.html*', timeout=8000)
        print('OK   el sitio bloqueado se reemplaza por la pantalla de Tilo')
        page.screenshot(path=str(root / 'shots' / 'sitio.png'))
        page.click('#go')
        page.wait_for_url('https://example.com/pagina', timeout=10000)
        print('OK   tras el desafío vuelve al sitio')
        ctx.close()
finally:
    srv.kill()
