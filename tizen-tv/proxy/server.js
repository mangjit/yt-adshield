// YT AdShield TV — Zero-Dependency LAN Proxy (Optional Standalone Mode)
// Serves https://www.youtube.com/tv to Samsung Tizen TVs with our TVHTML5 Cobalt UA,
// auto-injects dist/userScript.js into the HTML <head>, and blocks ad endpoints at network level.
'use strict';

const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const PORT = Number(process.env.PORT) || 8899;
const TIZEN_COBALT_UA =
  'Mozilla/5.0 (Linux; Tizen 6.0) Cobalt/23.lts.2.309559-gold (unlike Gecko) v8/8.8.278.8-jit gles Starboard/14, Samsung_TV_2022/T-PTMDEUC (Samsung, QN90B, Wired)';

const USER_SCRIPT_PATH = path.join(__dirname, '..', 'dist', 'userScript.js');
const BLOCKED_PATH_RE = /\/youtubei\/v1\/player\/ad_break|\/pagead\/|\/api\/stats\/ads|\/ptracking|\/get_midroll_info/i;

function getUserScript() {
  return fs.readFileSync(USER_SCRIPT_PATH, 'utf8');
}

const server = http.createServer((clientReq, clientRes) => {
  const reqUrl = clientReq.url || '/tv';

  if (reqUrl === '/__adshield_health') {
    clientRes.writeHead(200, { 'Content-Type': 'application/json' });
    clientRes.end(JSON.stringify({ ok: true, app: 'YT AdShield TV Proxy' }));
    return;
  }

  if (reqUrl === '/__adshield_userscript.js') {
    clientRes.writeHead(200, {
      'Content-Type': 'application/javascript; charset=utf-8',
      'Cache-Control': 'no-store'
    });
    clientRes.end(getUserScript());
    return;
  }

  // Block YouTube ad endpoints immediately at proxy level
  if (BLOCKED_PATH_RE.test(reqUrl)) {
    clientRes.writeHead(200, { 'Content-Type': 'application/json' });
    clientRes.end('{}');
    return;
  }

  const targetPath = reqUrl === '/' ? '/tv' : reqUrl;
  const headers = Object.assign({}, clientReq.headers, {
    host: 'www.youtube.com',
    origin: 'https://www.youtube.com',
    referer: 'https://www.youtube.com/tv',
    'user-agent': TIZEN_COBALT_UA,
    'accept-encoding': 'gzip'
  });
  // Strip Sec-CH-UA desktop client hints so YouTube never redirects /tv to desktop
  for (const h of Object.keys(headers)) {
    if (h.toLowerCase().startsWith('sec-ch-ua')) delete headers[h];
  }

  const upstreamReq = https.request(
    {
      hostname: 'www.youtube.com',
      port: 443,
      path: targetPath,
      method: clientReq.method,
      headers
    },
    (upstreamRes) => {
      const contentType = String(upstreamRes.headers['content-type'] || '');
      const isHtml = contentType.includes('text/html');
      const resHeaders = Object.assign({}, upstreamRes.headers);

      // Remove headers that block script injection or TV webview framing
      delete resHeaders['content-security-policy'];
      delete resHeaders['content-security-policy-report-only'];
      delete resHeaders['x-frame-options'];
      delete resHeaders['strict-transport-security'];

      if (isHtml) {
        const chunks = [];
        upstreamRes.on('data', (c) => chunks.push(c));
        upstreamRes.on('end', () => {
          const raw = Buffer.concat(chunks);
          const enc = String(upstreamRes.headers['content-encoding'] || '').toLowerCase();
          const decode = (buf, cb) => {
            if (enc === 'gzip') zlib.gunzip(buf, cb);
            else if (enc === 'br') zlib.brotliDecompress(buf, cb);
            else cb(null, buf);
          };

          decode(raw, (err, decoded) => {
            if (err) {
              clientRes.writeHead(upstreamRes.statusCode || 200, resHeaders);
              clientRes.end(raw);
              return;
            }
            let html = decoded.toString('utf8');
            const injectTag = '<script src="/__adshield_userscript.js"></script>';
            if (html.includes('<head>')) {
              html = html.replace('<head>', '<head>' + injectTag);
            } else {
              html = injectTag + html;
            }
            delete resHeaders['content-encoding'];
            delete resHeaders['content-length'];
            const outBuf = Buffer.from(html, 'utf8');
            resHeaders['content-length'] = String(outBuf.length);
            clientRes.writeHead(upstreamRes.statusCode || 200, resHeaders);
            clientRes.end(outBuf);
          });
        });
      } else {
        clientRes.writeHead(upstreamRes.statusCode || 200, resHeaders);
        upstreamRes.pipe(clientRes);
      }
    }
  );

  upstreamReq.on('error', (err) => {
    clientRes.writeHead(502, { 'Content-Type': 'text/plain' });
    clientRes.end('Upstream error: ' + err.message);
  });

  clientReq.pipe(upstreamReq);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[YT AdShield TV Proxy] Listening on http://0.0.0.0:${PORT}/tv`);
});
