import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dns from 'node:dns';

dns.setDefaultResultOrder('ipv4first');

const root = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT || 5501);
const hrmOrigin = 'https://app.vin-hrm.com';
const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8'
};

function send(res, status, body, contentType = 'text/plain; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': contentType, 'Cache-Control': 'no-store' });
  res.end(body);
}

async function proxyHrm(req, res, requestUrl) {
  try {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = chunks.length ? Buffer.concat(chunks) : undefined;
    const headers = {};
    for (const name of ['accept', 'content-type', 'authorization']) {
      if (req.headers[name]) headers[name] = req.headers[name];
    }
    const upstream = await fetch(`${hrmOrigin}${requestUrl.pathname}${requestUrl.search}`, {
      method: req.method,
      headers,
      body: ['GET', 'HEAD'].includes(req.method || 'GET') ? undefined : body,
      redirect: 'manual'
    });
    const responseBody = Buffer.from(await upstream.arrayBuffer());
    res.writeHead(upstream.status, {
      'Content-Type': upstream.headers.get('content-type') || 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    });
    res.end(responseBody);
  } catch (error) {
    send(res, 502, JSON.stringify({
      message: `Proxy HRM không kết nối được: ${error.message}`
    }), 'application/json; charset=utf-8');
  }
}

async function serveStatic(res, requestUrl) {
  const publicRoutes = {
    '/': '/index.html',
    '/app': '/truc-dem.html',
    '/gioi-thieu': '/gioi-thieu.html',
    '/huong-dan': '/huong-dan.html',
    '/viscoin': '/viscoin.html',
    '/chinh-sach-quyen-rieng': '/chinh-sach-quyen-rieng.html',
    '/dieu-khoan': '/dieu-khoan.html',
    '/lien-he': '/lien-he.html'
  };
  const pathname = publicRoutes[requestUrl.pathname] || decodeURIComponent(requestUrl.pathname);
  const relativePath = pathname.replace(/^[/\\]+/, '');
  const filePath = path.resolve(root, relativePath);
  if (filePath !== root && !filePath.startsWith(`${root}${path.sep}`)) {
    send(res, 403, 'Forbidden');
    return;
  }
  try {
    const info = await stat(filePath);
    if (!info.isFile()) throw new Error('Not a file');
    const body = await readFile(filePath);
    send(res, 200, body, mimeTypes[path.extname(filePath).toLowerCase()] || 'application/octet-stream');
  } catch {
    send(res, 404, 'Not found');
  }
}

function createVercelResponse(res) {
  const vercelRes = {
    status(code) {
      res.statusCode = code;
      return vercelRes;
    },
    setHeader(name, value) {
      res.setHeader(name, value);
      return vercelRes;
    },
    json(data) {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify(data));
      return vercelRes;
    },
    send(data) {
      if (typeof data === 'object' && !Buffer.isBuffer(data)) {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify(data));
      } else {
        res.end(data);
      }
      return vercelRes;
    },
    end(data) {
      res.end(data);
      return vercelRes;
    }
  };
  return vercelRes;
}

const server = http.createServer(async (req, res) => {
  const requestUrl = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
  
  if (requestUrl.pathname.startsWith('/api/')) {
    const apiName = requestUrl.pathname.slice(5); // e.g. "react-zalo"
    const localFilePath = path.join(root, 'api', `${apiName}.js`);
    
    let exists = false;
    try {
      const s = await stat(localFilePath);
      exists = s.isFile();
    } catch {}
    
    if (exists) {
      console.log(`[DevServer] Executing local API handler: ${apiName}`);
      try {
        // Read body
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        const rawBody = Buffer.concat(chunks).toString('utf-8');
        
        let parsedBody = {};
        if (rawBody && req.headers['content-type']?.includes('application/json')) {
          try {
            parsedBody = JSON.parse(rawBody);
          } catch (e) {
            console.error('Failed to parse JSON body:', e);
          }
        } else if (rawBody && req.headers['content-type']?.includes('application/x-www-form-urlencoded')) {
          parsedBody = Object.fromEntries(new URLSearchParams(rawBody));
        } else {
          parsedBody = rawBody;
        }

        // Build request query
        const query = Object.fromEntries(requestUrl.searchParams);

        const vercelReq = {
          method: req.method,
          headers: req.headers,
          query,
          body: parsedBody,
          url: req.url
        };

        const vercelRes = createVercelResponse(res);
        
        // Import local handler dynamically with cache-busting
        const modulePath = `./api/${apiName}.js?update=${Date.now()}`;
        const module = await import(modulePath);
        await module.default(vercelReq, vercelRes);
        return;
      } catch (err) {
        console.error(`[DevServer] Error executing local handler ${apiName}:`, err);
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: err.message }));
        return;
      }
    }

    await proxyHrm(req, res, requestUrl);
    return;
  }
  await serveStatic(res, requestUrl);
});

server.listen(port, '127.0.0.1', () => {
  console.log(`Lịch Trực Đêm: http://127.0.0.1:${port}/`);
  console.log('Proxy HRM đã sẵn sàng. Nhấn Ctrl+C để dừng.');
});
