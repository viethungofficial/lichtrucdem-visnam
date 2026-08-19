const HRM_ORIGIN = "https://app.vin-hrm.com";

// Lazily import Firebase Admin to avoid cold-start penalty when auth is fast.
let _auth;
async function getFirebaseAuth() {
  if (_auth) return _auth;
  const { cert, getApps, initializeApp } = await import('firebase-admin/app');
  const { getAuth } = await import('firebase-admin/auth');
  const raw = process.env.FIREBASE_GAME_SERVICE_ACCOUNT_JSON;
  if (!raw) throw new Error('Thiếu FIREBASE_GAME_SERVICE_ACCOUNT_JSON.');
  const parsed = JSON.parse(raw.trim().startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8'));
  if (parsed.private_key) parsed.private_key = parsed.private_key.replace(/\\n/g, '\n');
  const app = getApps().find((a) => a.name === 'hrm-proxy-admin')
    || initializeApp({ credential: cert(parsed) }, 'hrm-proxy-admin');
  _auth = getAuth(app);
  return _auth;
}

async function verifyToken(req) {
  // Authorization belongs to the upstream HRM session. Keep the Firebase
  // credential in a separate header so logging in to HRM (which has no HRM
  // token yet) can still be authenticated at the proxy boundary.
  const header = String(req.headers['x-visnam-firebase-token'] || '');
  if (!header.startsWith('Bearer ')) throw Object.assign(new Error('Chưa xác thực.'), { status: 401 });
  const auth = await getFirebaseAuth();
  return auth.verifyIdToken(header.slice(7));
}

function normalizeApiPath(value) {
  return String(value || "")
    .split("/")
    .filter(Boolean)
    .map(part => encodeURIComponent(decodeURIComponent(part)))
    .join("/");
}

export default async function handler(req, res) {
  const method = String(req.method || "GET").toUpperCase();
  if (!["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"].includes(method)) {
    res.setHeader("Allow", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
    return res.status(405).json({ message: "Method not allowed" });
  }
  if (method === "OPTIONS") return res.status(204).end();

  // Yêu cầu xác thực Firebase cho mọi request (trừ OPTIONS)
  try {
    await verifyToken(req);
  } catch (err) {
    return res.status(err.status || 401).json({ message: err.message || 'Xác thực thất bại.' });
  }

  const path = normalizeApiPath(req.query?.path);
  if (!path) return res.status(400).json({ message: "Thiếu đường dẫn API HRM." });

  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(req.query || {})) {
    if (key === "path") continue;
    for (const item of Array.isArray(value) ? value : [value]) {
      if (item !== undefined && item !== null) search.append(key, String(item));
    }
  }

  const upstreamUrl = `${HRM_ORIGIN}/api/${path}${search.size ? `?${search}` : ""}`;
  const headers = {
    accept: req.headers.accept || "application/json",
    "accept-language": "vi-VN,vi;q=0.9,en;q=0.8",
    origin: HRM_ORIGIN,
    referer: `${HRM_ORIGIN}/`,
    "user-agent": req.headers["user-agent"] || "Mozilla/5.0"
  };
  if (req.headers.authorization) headers.authorization = req.headers.authorization;
  if (req.headers["content-type"]) headers["content-type"] = req.headers["content-type"];

  const requestBody = ["GET", "HEAD"].includes(method)
    ? undefined
    : req.body == null
      ? undefined
      : typeof req.body === "string" || Buffer.isBuffer(req.body)
        ? req.body
        : JSON.stringify(req.body);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  try {
    const upstream = await fetch(upstreamUrl, {
      method,
      headers,
      body: requestBody,
      redirect: "manual",
      signal: controller.signal
    });
    const contentType = upstream.headers.get("content-type") || "application/json; charset=utf-8";
    const payload = Buffer.from(await upstream.arrayBuffer());
    res.setHeader("Content-Type", contentType);
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    return res.status(upstream.status).send(payload);
  } catch (error) {
    const message = error?.name === "AbortError"
      ? "Máy chủ HRM phản hồi quá lâu."
      : `Proxy HRM không kết nối được: ${error?.message || "Lỗi không xác định"}`;
    return res.status(502).json({ message });
  } finally {
    clearTimeout(timeout);
  }
}
