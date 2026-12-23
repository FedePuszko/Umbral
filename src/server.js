'use strict';
// Servidor local para la extensión. Solo escucha en 127.0.0.1.
const http = require('http');
const PORT = 47615;

function start(handlers, port = PORT) {
  const server = http.createServer((req, res) => {
    // El encabezado propio obliga a un preflight CORS que no respondemos,
    // así una página web cualquiera no puede usar este servidor.
    const host = `127.0.0.1:${server.address().port}`;
    if (req.method !== 'POST' || req.headers['x-umbral'] !== '1' || req.headers.host !== host) {
      res.writeHead(403).end();
      return;
    }
    let body = '';
    req.on('data', (d) => { body += d; if (body.length > 8192) req.destroy(); });
    req.on('end', () => {
      try {
        const { url } = JSON.parse(body);
        const fn = handlers[req.url];
        if (!fn || typeof url !== 'string') return res.writeHead(404).end();
        res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(fn(url)));
      } catch {
        res.writeHead(400).end();
      }
    });
  });
  server.on('error', (e) => console.error('Servidor local no disponible:', e.message));
  server.listen(port, '127.0.0.1');
  return server;
}

module.exports = { start, PORT };
