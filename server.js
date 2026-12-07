/**
 * 零依赖本地静态预览与管理员持久化服务器
 * 运行方式：node server.js
 * 官网地址：http://127.0.0.1:3000
 * 管理后台：http://127.0.0.1:3000/admin.html
 */

const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const PORT = Number(process.env.PORT) || 3000;
const ROOT = __dirname;
const CONTENT_FILE = path.join(ROOT, "data", "site-content.js");
const BACKUP_FILE = path.join(ROOT, "data", "site-content.backup.js");
const ADMIN_CONFIG_FILE = path.join(ROOT, "data", "admin-config.json");
const IMAGES_DIR = path.join(ROOT, "assets", "images");

// 内存会话表（token -> { username, createdAt }）
const sessions = new Map();
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 小时

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".mp4": "video/mp4",
  ".pdf": "application/pdf",
  ".ico": "image/x-icon"
};

function readAdminConfig() {
  try {
    const raw = fs.readFileSync(ADMIN_CONFIG_FILE, "utf8");
    const parsed = JSON.parse(raw);
    return {
      username: String(parsed.username || "admin"),
      password: String(parsed.password || "historylab2026")
    };
  } catch {
    return { username: "admin", password: "historylab2026" };
  }
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(JSON.stringify(payload));
}

function readJsonBody(req, maxBytes = 12 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error("请求体过大"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        const text = Buffer.concat(chunks).toString("utf8");
        resolve(text ? JSON.parse(text) : {});
      } catch {
        reject(new Error("JSON 格式无效"));
      }
    });
    req.on("error", reject);
  });
}

function getAuthToken(req) {
  const auth = req.headers.authorization || "";
  if (auth.startsWith("Bearer ")) {
    return auth.slice(7).trim();
  }
  return "";
}

function verifySession(req) {
  const token = getAuthToken(req);
  if (!token || !sessions.has(token)) return null;
  const sess = sessions.get(token);
  if (Date.now() - sess.createdAt > SESSION_TTL_MS) {
    sessions.delete(token);
    return null;
  }
  return sess;
}

function serializeSiteContent(dataObj) {
  const banner = [
    "/**",
    " * ============================================================================",
    " * 历史实验室官网 · 内容数据配置文件 (SITE_CONTENT)",
    " * 由管理后台自动保存，亦可直接手动编辑。",
    ` * 最近更新时间：${new Date().toLocaleString("zh-CN", { hour12: false })}`,
    " * ============================================================================",
    " */",
    ""
  ].join("\n");
  return `${banner}\nwindow.SITE_CONTENT = ${JSON.stringify(dataObj, null, 2)};\n`;
}

async function handleApi(req, res, urlPath) {
  // 1. 服务健康检查
  if (urlPath === "/api/health" && req.method === "GET") {
    return sendJson(res, 200, { ok: true, mode: "server" });
  }

  // 2. 管理员登录
  if (urlPath === "/api/login" && req.method === "POST") {
    try {
      const body = await readJsonBody(req, 64 * 1024);
      const cfg = readAdminConfig();
      const username = String(body.username || "").trim();
      const password = String(body.password || "");

      if (username === cfg.username && password === cfg.password) {
        const token = crypto.randomBytes(24).toString("hex");
        sessions.set(token, { username, createdAt: Date.now() });
        return sendJson(res, 200, { ok: true, token, username });
      }
      return sendJson(res, 401, { ok: false, error: "管理员账号或密码错误" });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  // 3. 验证会话
  if (urlPath === "/api/session" && req.method === "GET") {
    const sess = verifySession(req);
    if (!sess) return sendJson(res, 401, { ok: false });
    return sendJson(res, 200, { ok: true, username: sess.username });
  }

  // 4. 退出登录
  if (urlPath === "/api/logout" && req.method === "POST") {
    const token = getAuthToken(req);
    if (token) sessions.delete(token);
    return sendJson(res, 200, { ok: true });
  }

  // 5. 保存网站全部内容到 data/site-content.js
  if (urlPath === "/api/content" && req.method === "PUT") {
    const sess = verifySession(req);
    if (!sess) return sendJson(res, 401, { ok: false, error: "登录已失效，请重新登录" });

    try {
      const body = await readJsonBody(req, 8 * 1024 * 1024);
      if (!body || typeof body !== "object" || !body.lab || !body.team || !body.exhibitions) {
        return sendJson(res, 400, { ok: false, error: "数据结构不完整，拒绝保存" });
      }
      // 先备份旧文件
      if (fs.existsSync(CONTENT_FILE)) {
        fs.copyFileSync(CONTENT_FILE, BACKUP_FILE);
      }
      fs.writeFileSync(CONTENT_FILE, serializeSiteContent(body), "utf8");
      return sendJson(res, 200, {
        ok: true,
        savedAt: new Date().toLocaleString("zh-CN", { hour12: false })
      });
    } catch (err) {
      return sendJson(res, 500, { ok: false, error: "保存失败：" + err.message });
    }
  }

  // 6. 上传图片到 assets/images/
  if (urlPath === "/api/upload" && req.method === "POST") {
    const sess = verifySession(req);
    if (!sess) return sendJson(res, 401, { ok: false, error: "请先登录管理员账号" });

    try {
      const body = await readJsonBody(req, 10 * 1024 * 1024);
      const dataUrl = String(body.dataUrl || "");
      const origName = String(body.filename || "image.png");
      const match = dataUrl.match(/^data:(image\/(?:png|jpeg|jpg|webp|gif|svg\+xml));base64,(.+)$/);
      if (!match) {
        return sendJson(res, 400, { ok: false, error: "仅支持 PNG/JPG/WebP/GIF/SVG 图片上传" });
      }

      const extMap = {
        "image/png": ".png",
        "image/jpeg": ".jpg",
        "image/jpg": ".jpg",
        "image/webp": ".webp",
        "image/gif": ".gif",
        "image/svg+xml": ".svg"
      };
      const ext = extMap[match[1]] || ".png";
      const safeStem = path
        .basename(origName, path.extname(origName))
        .replace(/[^a-zA-Z0-9\u4e00-\u9fa5_-]/g, "_")
        .slice(0, 32) || "upload";
      const finalName = `${safeStem}-${Date.now().toString(36)}${ext}`;

      fs.mkdirSync(IMAGES_DIR, { recursive: true });
      const buffer = Buffer.from(match[2], "base64");
      fs.writeFileSync(path.join(IMAGES_DIR, finalName), buffer);

      return sendJson(res, 200, { ok: true, path: `assets/images/${finalName}` });
    } catch (err) {
      return sendJson(res, 500, { ok: false, error: "上传失败：" + err.message });
    }
  }

  return sendJson(res, 404, { ok: false, error: "API 路由不存在" });
}

// 仅允许本机访问管理后台与写入类接口；局域网内其他人只能浏览官网
function isLocalRequest(req) {
  const addr = (req.socket && req.socket.remoteAddress) || "";
  return addr === "127.0.0.1" || addr === "::1" || addr === "::ffff:127.0.0.1";
}

const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent((req.url || "/").split("?")[0]);

  const lowerPath = urlPath.toLowerCase();
  const isAdminRoute =
    lowerPath.startsWith("/api/") && lowerPath !== "/api/health" ||
    lowerPath === "/admin.html" ||
    lowerPath === "/js/admin.js" ||
    lowerPath === "/styles/admin.css";
  if (isAdminRoute && !isLocalRequest(req)) {
    res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("403 Forbidden：管理后台仅限本机访问");
    return;
  }

  if (urlPath.startsWith("/api/")) {
    handleApi(req, res, urlPath);
    return;
  }

  // 禁止通过 HTTP 直接读取管理员密码配置文件
  const normalized = path.normalize(urlPath).replace(/^(\.\.[/\\])+/, "");
  if (normalized.toLowerCase().includes("admin-config.json")) {
    res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("403 Forbidden");
    return;
  }

  let filePath = path.join(ROOT, normalized === "\\" || normalized === "/" ? "index.html" : normalized);

  fs.stat(filePath, (err, stats) => {
    if (err) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("404 Not Found");
      return;
    }
    if (stats.isDirectory()) {
      filePath = path.join(filePath, "index.html");
      fs.stat(filePath, (dirErr, dirStats) => {
        if (dirErr) {
          res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
          res.end("404 Not Found");
          return;
        }
        serveFile(filePath, dirStats);
      });
      return;
    }
    serveFile(filePath, stats);
  });

  function serveFile(targetPath, stats) {
    const ext = path.extname(targetPath).toLowerCase();
    const contentType = MIME_TYPES[ext] || "application/octet-stream";
    const cacheControl = ext === ".js" ? "no-cache" : "no-store";
    const rangeHeader = req.headers.range;

    if (rangeHeader) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader);
      if (match) {
        const total = stats.size;
        let start = match[1] ? parseInt(match[1], 10) : 0;
        let end = match[2] ? parseInt(match[2], 10) : total - 1;
        if (!match[1] && match[2]) {
          start = Math.max(0, total - parseInt(match[2], 10));
          end = total - 1;
        }
        if (start >= total || start > end) {
          res.writeHead(416, { "Content-Range": `bytes */${total}` });
          res.end();
          return;
        }
        end = Math.min(end, total - 1);
        res.writeHead(206, {
          "Content-Range": `bytes ${start}-${end}/${total}`,
          "Accept-Ranges": "bytes",
          "Content-Length": end - start + 1,
          "Content-Type": contentType,
          "Cache-Control": cacheControl
        });
        fs.createReadStream(targetPath, { start, end }).pipe(res);
        return;
      }
    }

    res.writeHead(200, {
      "Accept-Ranges": "bytes",
      "Content-Length": stats.size,
      "Content-Type": contentType,
      "Cache-Control": cacheControl
    });
    fs.createReadStream(targetPath).pipe(res);
  }
});

// 默认仅本机可访问；设置 HOST=0.0.0.0 后同一局域网内的人也能浏览
// （管理后台始终仅限本机）
const HOST = process.env.HOST || "127.0.0.1";
server.listen(PORT, HOST, () => {
  console.log(`历史实验室官网已启动：http://127.0.0.1:${PORT}`);
  console.log(`管理员内容后台地址（仅本机）：http://127.0.0.1:${PORT}/admin.html`);
  if (HOST === "0.0.0.0") {
    const nets = require("os").networkInterfaces();
    Object.keys(nets).forEach((name) => {
      (nets[name] || []).forEach((n) => {
        if (n.family === "IPv4" && !n.internal) {
          console.log(`局域网访问地址（发给同一 Wi-Fi 的人）：http://${n.address}:${PORT}`);
        }
      });
    });
  }
});
