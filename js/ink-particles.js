/**
 * ============================================================================
 * 写意彩墨 · 流动粒子卡片 (InkParticles)
 * ----------------------------------------------------------------------------
 * 把一张"浅色底 + 中央彩墨晕染 + 底部标题"的卡片图拆成三层：
 *   1. 干净底纸层：用边界插值把彩墨区域"擦"回底色，保留卡片边框与底部标题；
 *   2. 墨色残影层：按"色转透明度"提取纯颜料色与浓度，低透明度缓慢呼吸；
 *   3. 粒子层：按墨色浓度采样数千颗柔光墨点，在时变流场中随意流动、
 *      聚散、重生，鼠标经过时会被轻轻拨开并打旋。
 *
 * 用法：
 *   const handle = window.InkParticles.attach(frameElement, "assets/images/xxx.png");
 *   handle.destroy();
 *
 * 注意：需要通过 http(s) 访问（例如 node server.js）。
 *       以 file:// 直接双击打开时浏览器禁止读取像素，会自动降级为静态图片。
 * ============================================================================
 */
(function () {
  "use strict";

  const PROC_W = 360; // 图像分析分辨率（宽度）
  const OUT_W = 480; // 横版 16:9 输出画布宽度
  const OUT_H = 270; // 横版 16:9 输出画布高度
  const SATURATION = 0.72; // 彩墨饱和度系数
  const PASTEL_LIFT = 0.56; // 提亮柔化系数（将墨色拉浅至淡雅粉彩色调）
  const TEXT_TOP = 0.78; // 标题区域起始（相对高度）
  const REGION = { x0: 0.035, x1: 0.965, y0: 0.03, y1: 0.79 };

  function toPastel(r, g, b, satFactor, lift) {
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const dr = lum + (r - lum) * satFactor;
    const dg = lum + (g - lum) * satFactor;
    const db = lum + (b - lum) * satFactor;
    return [
      Math.max(0, Math.min(255, dr + (255 - dr) * lift)),
      Math.max(0, Math.min(255, dg + (255 - dg) * lift)),
      Math.max(0, Math.min(255, db + (255 - db) * lift))
    ];
  }

  const analysisCache = new Map(); // src -> Promise<analysis>
  const spriteCache = new Map(); // colorKey -> canvas
  const instances = new Set();

  const reducedMotion =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // --------------------------------------------------------------------------
  // 图像加载与分析
  // --------------------------------------------------------------------------
  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.decoding = "async";
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("图片加载失败: " + src));
      img.src = src;
    });
  }

  function getAnalysis(src) {
    if (!analysisCache.has(src)) {
      const p = loadImage(src).then(analyze);
      p.catch(() => analysisCache.delete(src));
      analysisCache.set(src, p);
    }
    return analysisCache.get(src);
  }

  function getIconTargets(src) {
    if (!analysisCache.has("icon:" + src)) {
      const p = loadImage(src).then((img) => {
        const S = 160;
        const c = document.createElement("canvas");
        c.width = c.height = S;
        const cx = c.getContext("2d", { willReadFrequently: true });
        cx.drawImage(img, 0, 0, S, S);
        const d = cx.getImageData(0, 0, S, S).data;
        const pts = [];
        let minX = S, minY = S, maxX = 0, maxY = 0;
        for (let y = 0; y < S; y++) {
          for (let x = 0; x < S; x++) {
            const a = d[(y * S + x) * 4 + 3];
            if (a > 60) {
              pts.push(x, y);
              if (x < minX) minX = x;
              if (x > maxX) maxX = x;
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
            }
          }
        }
        // 归一化到以中心为原点、最长边 = 1
        const span = Math.max(1, maxX - minX, maxY - minY);
        const mx = (minX + maxX) / 2, my = (minY + maxY) / 2;
        const n = pts.length / 2;
        const out = new Float32Array(pts.length);
        for (let k = 0; k < n; k++) {
          out[k * 2] = (pts[k * 2] + Math.random() - mx) / span;
          out[k * 2 + 1] = (pts[k * 2 + 1] + Math.random() - my) / span;
        }
        return out;
      });
      p.catch(() => analysisCache.delete("icon:" + src));
      analysisCache.set("icon:" + src, p);
    }
    return analysisCache.get("icon:" + src);
  }

  function smoothArray(arr, radius) {
    const n = arr.length;
    const out = new Array(n);
    for (let i = 0; i < n; i++) {
      let r = 0, g = 0, b = 0, c = 0;
      for (let k = Math.max(0, i - radius); k <= Math.min(n - 1, i + radius); k++) {
        r += arr[k][0];
        g += arr[k][1];
        b += arr[k][2];
        c++;
      }
      out[i] = [r / c, g / c, b / c];
    }
    return out;
  }

  // 底色通常是最浅的：对边界采样做"偏亮"的稳健处理，避免被溢出的墨迹拉暗
  function lightBias(arr, radius) {
    const n = arr.length;
    const out = new Array(n);
    for (let i = 0; i < n; i++) {
      let best = arr[i];
      let bestL = best[0] + best[1] + best[2];
      for (let k = Math.max(0, i - radius); k <= Math.min(n - 1, i + radius); k++) {
        const L = arr[k][0] + arr[k][1] + arr[k][2];
        if (L > bestL) {
          bestL = L;
          best = arr[k];
        }
      }
      out[i] = best;
    }
    return out;
  }

  function analyze(img) {
    const W = PROC_W;
    const H = Math.round((PROC_W * img.naturalHeight) / img.naturalWidth);
    const work = document.createElement("canvas");
    work.width = W;
    work.height = H;
    const wctx = work.getContext("2d", { willReadFrequently: true });
    wctx.drawImage(img, 0, 0, W, H);

    // file:// 下这里会抛出 SecurityError，由调用方降级
    const srcData = wctx.getImageData(0, 0, W, H);
    const d = srcData.data;

    const x0 = Math.round(W * REGION.x0);
    const x1 = Math.round(W * REGION.x1);
    const y0 = Math.round(H * REGION.y0);
    const y1 = Math.round(H * REGION.y1);

    function sample(px, py) {
      let r = 0, g = 0, b = 0, n = 0;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const x = Math.min(W - 1, Math.max(0, px + dx));
          const y = Math.min(H - 1, Math.max(0, py + dy));
          const i = (y * W + x) * 4;
          r += d[i];
          g += d[i + 1];
          b += d[i + 2];
          n++;
        }
      }
      return [r / n, g / n, b / n];
    }

    // 边界底色采样 → 偏亮稳健化 → 平滑
    const top = [], bot = [], left = [], right = [];
    for (let x = x0; x <= x1; x++) {
      top.push(sample(x, y0));
      bot.push(sample(x, y1));
    }
    for (let y = y0; y <= y1; y++) {
      left.push(sample(x0, y));
      right.push(sample(x1, y));
    }
    const prep = (a) => smoothArray(smoothArray(lightBias(a, 10), 12), 12);
    const T = prep(top), B = prep(bot), L = prep(left), R = prep(right);
    const c00 = T[0], c10 = T[T.length - 1], c01 = B[0], c11 = B[B.length - 1];

    const cleanData = wctx.createImageData(W, H);
    const ghostData = wctx.createImageData(W, H);
    const cd = cleanData.data;
    const gd = ghostData.data;
    cd.set(d);

    const pigment = new Float32Array(W * H * 3); // 纯颜料色
    const density = new Float32Array(W * H); // 墨色浓度 0..1
    const feather = 7;
    const rw = x1 - x0;
    const rh = y1 - y0;

    for (let y = y0; y <= y1; y++) {
      const v = (y - y0) / rh;
      const Lc = L[y - y0], Rc = R[y - y0];
      for (let x = x0; x <= x1; x++) {
        const u = (x - x0) / rw;
        const Tc = T[x - x0], Bc = B[x - x0];
        const i = y * W + x;
        const i4 = i * 4;

        // Coons 曲面插值得到该点的"底纸色"
        const bg = [0, 0, 0];
        for (let c = 0; c < 3; c++) {
          bg[c] =
            (1 - v) * Tc[c] + v * Bc[c] + (1 - u) * Lc[c] + u * Rc[c] -
            ((1 - u) * (1 - v) * c00[c] + u * (1 - v) * c10[c] + (1 - u) * v * c01[c] + u * v * c11[c]);
        }

        const edge = Math.min(x - x0, x1 - x, y - y0, y1 - y);
        const m = Math.max(0, Math.min(1, edge / feather));

        // 色转透明度：O = a*C + (1-a)*Bg
        const O0 = d[i4], O1 = d[i4 + 1], O2 = d[i4 + 2];
        let a = 0;
        for (let c = 0; c < 3; c++) {
          const o = c === 0 ? O0 : c === 1 ? O1 : O2;
          const b = Math.max(1, bg[c]);
          const darker = (b - o) / b;
          const lighter = (o - b) / Math.max(1, 255 - b);
          a = Math.max(a, darker, lighter * 0.6);
        }
        a = Math.max(0, Math.min(1, (a - 0.012) * 1.04)) * m;

        // 干净底纸
        cd[i4] = O0 * (1 - m) + bg[0] * m;
        cd[i4 + 1] = O1 * (1 - m) + bg[1] * m;
        cd[i4 + 2] = O2 * (1 - m) + bg[2] * m;

        if (a > 0.004) {
          const raw0 = Math.max(0, Math.min(255, bg[0] + (O0 - bg[0]) / a));
          const raw1 = Math.max(0, Math.min(255, bg[1] + (O1 - bg[1]) / a));
          const raw2 = Math.max(0, Math.min(255, bg[2] + (O2 - bg[2]) / a));
          const [C0, C1, C2] = toPastel(raw0, raw1, raw2, SATURATION, PASTEL_LIFT);
          gd[i4] = C0;
          gd[i4 + 1] = C1;
          gd[i4 + 2] = C2;
          gd[i4 + 3] = a * 255;
          pigment[i * 3] = C0;
          pigment[i * 3 + 1] = C1;
          pigment[i * 3 + 2] = C2;
          density[i] = a;
        }
      }
    }

    // 计算原图底纸平均色，用于精准抠出底部标题文字
    const avgRawBg = [
      (c00[0] + c10[0] + c01[0] + c11[0]) / 4,
      (c00[1] + c10[1] + c01[1] + c11[1]) / 4,
      (c00[2] + c10[2] + c01[2] + c11[2]) / 4
    ];

    // 提取原图底部标题文字为透明图层，按 1:1 比例重排到底部居中，避免 16:9 拉伸变形
    const tx0 = Math.round(W * 0.08);
    const tx1 = Math.round(W * 0.92);
    const ty0 = Math.round(H * 0.79);
    const ty1 = Math.round(H * 0.93);
    const tw = tx1 - tx0;
    const th = ty1 - ty0;
    const titleCanvas = document.createElement("canvas");
    titleCanvas.width = tw;
    titleCanvas.height = th;
    const tctx = titleCanvas.getContext("2d");
    const tImg = tctx.createImageData(tw, th);
    const td = tImg.data;
    for (let y = 0; y < th; y++) {
      for (let x = 0; x < tw; x++) {
        const si = ((ty0 + y) * W + (tx0 + x)) * 4;
        const di = (y * tw + x) * 4;
        const O0 = d[si], O1 = d[si + 1], O2 = d[si + 2];
        let a = 0;
        for (let c = 0; c < 3; c++) {
          const o = c === 0 ? O0 : c === 1 ? O1 : O2;
          const b = Math.max(1, avgRawBg[c]);
          a = Math.max(a, (b - o) / b);
        }
        a = Math.max(0, Math.min(1, (a - 0.03) * 1.15));
        if (a > 0.01) {
          td[di] = Math.max(0, Math.min(255, avgRawBg[0] + (O0 - avgRawBg[0]) / a));
          td[di + 1] = Math.max(0, Math.min(255, avgRawBg[1] + (O1 - avgRawBg[1]) / a));
          td[di + 2] = Math.max(0, Math.min(255, avgRawBg[2] + (O2 - avgRawBg[2]) / a));
          td[di + 3] = a * 255;
        }
      }
    }
    tctx.putImageData(tImg, 0, 0);

    const rawGhostCanvas = document.createElement("canvas");
    rawGhostCanvas.width = W;
    rawGhostCanvas.height = H;
    rawGhostCanvas.getContext("2d").putImageData(ghostData, 0, 0);

    // 透明底纸层（仅保留居中底部标题，让下方的白色液态玻璃背景透出来）
    const cleanCanvas = document.createElement("canvas");
    cleanCanvas.width = OUT_W;
    cleanCanvas.height = OUT_H;
    const cctx = cleanCanvas.getContext("2d");
    const dstTitleH = Math.round(OUT_H * 0.19);
    const dstTitleW = Math.round(dstTitleH * (tw / th));
    cctx.drawImage(
      titleCanvas,
      Math.round((OUT_W - dstTitleW) / 2),
      Math.round(OUT_H * 0.775),
      dstTitleW,
      dstTitleH
    );

    // 合成横版 16:9 的墨色残影层（保持自然比例居中）
    const dstInkH = OUT_H * 0.82;
    const dstInkW = dstInkH * (rw / rh) * 1.18;
    const dstInkX = (OUT_W - dstInkW) / 2;
    const dstInkY = OUT_H * 0.01;

    const ghostCanvas = document.createElement("canvas");
    ghostCanvas.width = OUT_W;
    ghostCanvas.height = OUT_H;
    ghostCanvas.getContext("2d").drawImage(
      rawGhostCanvas,
      x0, y0, rw, rh,
      dstInkX, dstInkY, dstInkW, dstInkH
    );

    // 粒子"落点池"：按浓度加权采样并映射到 16:9 坐标
    const cand = [];
    const weights = [];
    let total = 0;
    let cx = 0, cy = 0, cw = 0;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const i = y * W + x;
        const a = density[i];
        if (a > 0.035) {
          const w = Math.pow(a, 1.15);
          total += w;
          cand.push(i);
          weights.push(total);
          cx += x * w;
          cy += y * w;
          cw += w;
        }
      }
    }

    const POOL = 9000;
    const pool = {
      size: 0,
      hx: new Float32Array(POOL),
      hy: new Float32Array(POOL),
      a: new Float32Array(POOL),
      sprite: new Array(POOL)
    };

    if (cand.length > 0) {
      for (let k = 0; k < POOL; k++) {
        const r = Math.random() * total;
        let lo = 0, hi = weights.length - 1;
        while (lo < hi) {
          const mid = (lo + hi) >> 1;
          if (weights[mid] < r) lo = mid + 1;
          else hi = mid;
        }
        const i = cand[lo];
        const x = (i % W) + Math.random();
        const y = ((i / W) | 0) + Math.random();
        pool.hx[k] = (dstInkX + ((x - x0) / rw) * dstInkW) / OUT_W;
        pool.hy[k] = (dstInkY + ((y - y0) / rh) * dstInkH) / OUT_H;
        pool.a[k] = density[i];
        pool.sprite[k] = getSprite(pigment[i * 3], pigment[i * 3 + 1], pigment[i * 3 + 2]);
      }
      pool.size = POOL;
    }

    const centerX = cw > 0
      ? (dstInkX + ((cx / cw - x0) / rw) * dstInkW) / OUT_W
      : 0.5;
    const centerY = cw > 0
      ? (dstInkY + ((cy / cw - y0) / rh) * dstInkH) / OUT_H
      : 0.4;

    return {
      W: OUT_W,
      H: OUT_H,
      aspect: OUT_H / OUT_W,
      cleanCanvas,
      ghostCanvas,
      pool,
      center: { x: centerX, y: centerY }
    };
  }

  // 柔光墨点精灵（按颜色量化缓存）
  function getSprite(r, g, b) {
    const q = 12;
    const R = Math.round(r / q) * q;
    const G = Math.round(g / q) * q;
    const B = Math.round(b / q) * q;
    const key = (R << 16) | (G << 8) | B;
    let s = spriteCache.get(key);
    if (s) return s;
    s = document.createElement("canvas");
    s.width = s.height = 32;
    const c = s.getContext("2d");
    const grad = c.createRadialGradient(16, 16, 0, 16, 16, 16);
    const col = `${Math.min(255, R)},${Math.min(255, G)},${Math.min(255, B)}`;
    grad.addColorStop(0, `rgba(${col},0.85)`);
    grad.addColorStop(0.3, `rgba(${col},0.55)`);
    grad.addColorStop(0.65, `rgba(${col},0.16)`);
    grad.addColorStop(1, `rgba(${col},0)`);
    c.fillStyle = grad;
    c.fillRect(0, 0, 32, 32);
    spriteCache.set(key, s);
    return s;
  }

  // --------------------------------------------------------------------------
  // 时变流场（多层正弦叠加的平滑伪噪声）
  // --------------------------------------------------------------------------
  function flowAngle(x, y, t, seed) {
    const n =
      Math.sin(x * 2.6 + t * 0.21 + seed + Math.sin(y * 3.1 - t * 0.17) * 1.4) +
      Math.sin(y * 2.2 - t * 0.14 + Math.sin(x * 3.6 + t * 0.12 + seed) * 1.2) * 0.85 +
      Math.sin((x + y) * 5.1 + t * 0.09 - seed) * 0.35;
    return n * 1.85 - 0.45;
  }

  // --------------------------------------------------------------------------
  // 单张卡片实例
  // --------------------------------------------------------------------------
  function attach(frame, src, options) {
    const opts = options || {};
    const canvas = document.createElement("canvas");
    canvas.className = "wheel-ink-canvas";
    canvas.setAttribute("aria-hidden", "true");
    frame.appendChild(canvas);
    const ctx = canvas.getContext("2d");

    const card = opts.card || frame.closest("[data-wheel-card]") || frame;
    const seed = Math.random() * 10;

    const inst = {
      ready: false,
      destroyed: false,
      data: null,
      w: 0,
      h: 0,
      dpr: 1,
      count: 0,
      p: null,
      energy: 1,
      hover: false,
      mx: -10,
      my: -10,
      pointerActive: false,
      frameSkip: 0,
      icon: null,
      morph: 0, // 0 = 自由流动, 1 = 凝聚成图标
      morphTime: 0,
      converging: false,
      tx: null,
      ty: null,
      delay: null,
      render: null
    };

    function startConverge() {
      if (!inst.ready || !inst.icon || inst.count <= 0) return;
      if (!inst.tx) assignTargets();
      if (!inst.converging) {
        inst.converging = true;
        inst.morphTime = inst.morph * 0.6;
        inst.pointerActive = false;
      }
    }

    function stopConverge() {
      if (!inst.converging) return;
      inst.converging = false;
      const P = inst.p;
      if (!P) return;
      for (let i = 0; i < inst.count; i++) {
        // 散开时赋予轻柔的随机漂移，并让游离粒子自然重生回水墨中
        const a = Math.random() * Math.PI * 2;
        const sp = 0.01 + Math.random() * 0.02;
        P.vx[i] = Math.cos(a) * sp;
        P.vy[i] = Math.sin(a) * sp;
        if (P.free[i] === 1) {
          P.maxLife[i] = P.life[i] + 1.0 + Math.random() * 2.2;
        } else {
          P.maxLife[i] = P.life[i] + 4.0 + Math.random() * 6.0;
        }
      }
    }

    if (opts.iconSrc) {
      getIconTargets(opts.iconSrc)
        .then((pts) => {
          inst.icon = pts;
          if (inst.hover && !inst.destroyed) startConverge();
        })
        .catch(() => {});
    }

    function assignTargets() {
      const N = inst.count;
      const pts = inst.icon;
      const n = pts.length / 2;
      const aspect = inst.data.aspect;
      const size = 0.34; // 横版 16:9 下图标占卡片宽度比例（约占高度 60%）
      const cx = 0.5;
      const cy = (TEXT_TOP * aspect) * 0.5;
      inst.tx = new Float32Array(N);
      inst.ty = new Float32Array(N);
      inst.delay = new Float32Array(N);
      for (let i = 0; i < N; i++) {
        const k = ((i / N) * n + Math.random() * (n / N)) | 0;
        const kk = Math.min(n - 1, k);
        inst.tx[i] = cx + pts[kk * 2] * size;
        inst.ty[i] = cy + pts[kk * 2 + 1] * size;
        inst.delay[i] = Math.random() * 0.55;
      }
      // 打乱对应关系，让粒子从各个方向飞入
      for (let i = N - 1; i > 0; i--) {
        const j = (Math.random() * (i + 1)) | 0;
        let t = inst.tx[i]; inst.tx[i] = inst.tx[j]; inst.tx[j] = t;
        t = inst.ty[i]; inst.ty[i] = inst.ty[j]; inst.ty[j] = t;
      }
    }

    function buildParticles(data) {
      const compact = (window.innerWidth || 1200) <= 860;
      const N = data.pool.size === 0 ? 0 : compact ? 900 : 1500;
      inst.count = N;
      inst.p = {
        hx: new Float32Array(N),
        hy: new Float32Array(N),
        ox: new Float32Array(N),
        oy: new Float32Array(N),
        vx: new Float32Array(N),
        vy: new Float32Array(N),
        life: new Float32Array(N),
        maxLife: new Float32Array(N),
        size: new Float32Array(N),
        alpha: new Float32Array(N),
        free: new Uint8Array(N),
        sprite: new Array(N)
      };
      for (let i = 0; i < N; i++) respawn(i, true);
    }

    function respawn(i, initial) {
      const P = inst.p;
      const pool = inst.data.pool;
      const k = (Math.random() * pool.size) | 0;
      const aspect = inst.data.aspect;
      P.hx[i] = pool.hx[k];
      P.hy[i] = pool.hy[k] * aspect; // 统一以"卡片宽度"为单位
      P.ox[i] = 0;
      P.oy[i] = 0;
      P.vx[i] = 0;
      P.vy[i] = 0;
      const free = Math.random() < 0.26 ? 1 : 0;
      P.free[i] = free;
      P.maxLife[i] = free ? 2.6 + Math.random() * 3.6 : 6 + Math.random() * 8;
      P.life[i] = initial ? Math.random() * P.maxLife[i] : 0;
      const a = pool.a[k];
      P.alpha[i] = Math.min(1, 0.18 + a * 0.85) * (free ? 0.8 : 1);
      P.size[i] = free
        ? 0.007 + Math.random() * 0.012
        : 0.02 + Math.random() * 0.035 + a * 0.012;
      P.sprite[i] = pool.sprite[k];
    }

    function resizeIfNeeded() {
      const w = frame.clientWidth;
      const h = frame.clientHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (w === inst.w && h === inst.h && dpr === inst.dpr) return;
      inst.w = w;
      inst.h = h;
      inst.dpr = dpr;
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(h * dpr));
    }

    function step(t, dt) {
      const P = inst.p;
      const N = inst.count;
      if (inst.converging) {
        inst.morphTime += dt;
        inst.morph = Math.min(1, inst.morph + dt / 1.8);
        for (let i = 0; i < N; i++) {
          const local = Math.max(0, inst.morphTime - inst.delay[i]);
          const k = Math.min(1, dt * (1.2 + local * 3.6));
          const x = P.hx[i] + P.ox[i];
          const y = P.hy[i] + P.oy[i];
          // 凝聚到位后保留轻柔缓慢的粒子呼吸微动
          const shimmer = inst.morph > 0.7 ? 0.0014 : 0;
          const tx = inst.tx[i] + Math.sin(t * 1.2 + i * 1.7) * shimmer;
          const ty = inst.ty[i] + Math.cos(t * 1.0 + i * 2.3) * shimmer;
          // 轻缓旋涡收拢
          const dx = tx - x;
          const dy = ty - y;
          const swirl = Math.max(0, 1 - local * 1.1) * 0.55;
          P.ox[i] += (dx - dy * swirl) * k;
          P.oy[i] += (dy + dx * swirl) * k;
          P.vx[i] = 0;
          P.vy[i] = 0;
          P.life[i] = Math.max(P.life[i], 1.2);
          P.maxLife[i] = P.life[i] + 10;
        }
        return;
      }
      if (inst.morph > 0) {
        inst.morph = Math.max(0, inst.morph - dt / 1.6);
      }
      const aspect = inst.data.aspect;
      const textLimit = TEXT_TOP * aspect;
      const targetEnergy = inst.hover ? 1.25 : 1;
      inst.energy += (targetEnergy - inst.energy) * Math.min(1, dt * 1.6);
      const motion = reducedMotion ? 0.3 : 1;
      const baseSpeed = 0.026 * inst.energy * motion;
      const steer = Math.min(1, dt * 1.3);
      const mx = inst.mx, my = inst.my;
      const useMouse = inst.pointerActive && !inst.icon;
      const MR = 0.17;

      for (let i = 0; i < N; i++) {
        P.life[i] += dt;
        if (P.life[i] >= P.maxLife[i]) {
          respawn(i, false);
          continue;
        }
        const x = P.hx[i] + P.ox[i];
        const y = P.hy[i] + P.oy[i];
        const free = P.free[i] === 1;
        const ang = flowAngle(x, y, t, seed);
        const sp = baseSpeed * (free ? 1.7 : 1);
        P.vx[i] += (Math.cos(ang) * sp - P.vx[i]) * steer;
        P.vy[i] += (Math.sin(ang) * sp - 0.004 * motion - P.vy[i]) * steer;

        if (!free) {
          const k = 0.65 + inst.morph * 1.1;
          P.vx[i] -= P.ox[i] * k * dt;
          P.vy[i] -= P.oy[i] * k * dt;
          if (inst.morph > 0.02) {
            const damp = Math.max(0, 1 - dt * 1.8);
            P.vx[i] *= damp;
            P.vy[i] *= damp;
          }
        }

        if (useMouse) {
          const dx = x - mx;
          const dy = y - my;
          const d2 = dx * dx + dy * dy;
          if (d2 < MR * MR && d2 > 1e-6) {
            const dist = Math.sqrt(d2);
            const f = (1 - dist / MR) * (1 - dist / MR) * 0.28 * dt * motion;
            P.vx[i] += (dx / dist) * f - (dy / dist) * f * 0.8;
            P.vy[i] += (dy / dist) * f + (dx / dist) * f * 0.8;
          }
        }

        P.ox[i] += P.vx[i] * dt;
        P.oy[i] += P.vy[i] * dt;

        if (y > textLimit + 0.05 || x < -0.05 || x > 1.05 || y < -0.05) {
          respawn(i, false);
        }
      }
    }

    function draw(t, lowQuality) {
      const data = inst.data;
      const w = inst.w;
      const h = inst.h;
      const dpr = inst.dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.globalAlpha = 1;
      ctx.drawImage(data.cleanCanvas, 0, 0, w, h);

      // 墨色残影：缓慢呼吸 + 轻微漂移，让整体轮廓始终可辨
      const cx = data.center.x * w;
      const cy = data.center.y * h;
      const breathe = 1 + Math.sin(t * 0.32 + seed) * 0.012;
      const ghostAlpha = (0.6 - (inst.energy - 1) * 0.2) * (1 - inst.morph);
      ctx.save();
      ctx.translate(cx + Math.sin(t * 0.27 + seed) * w * 0.006, cy + Math.cos(t * 0.21 + seed) * w * 0.005);
      ctx.scale(breathe, breathe);
      ctx.rotate(Math.sin(t * 0.17 + seed) * 0.008);
      ctx.globalAlpha = ghostAlpha;
      ctx.drawImage(data.ghostCanvas, -cx, -cy, w, h);
      ctx.restore();

      ctx.save();
      ctx.translate(cx - Math.sin(t * 0.23 + seed) * w * 0.01, cy - Math.cos(t * 0.19) * w * 0.008);
      ctx.scale(1.015, 1.015);
      ctx.globalAlpha = 0.12 * (1 - inst.morph);
      ctx.drawImage(data.ghostCanvas, -cx, -cy, w, h);
      ctx.restore();

      // 粒子
      const P = inst.p;
      const N = lowQuality && !inst.converging ? (inst.count * 0.55) | 0 : inst.count;
      const morph = inst.morph;
      const textLimit = TEXT_TOP * data.aspect;
      const scale = w; // 单位 → 像素
      for (let i = 0; i < N; i++) {
        const life = P.life[i];
        const maxLife = P.maxLife[i];
        const fadeIn = Math.min(1, life / 0.9);
        const fadeOut = Math.min(1, (maxLife - life) / 1.4);
        const x = P.hx[i] + P.ox[i];
        const y = P.hy[i] + P.oy[i];
        let a = P.alpha[i] * fadeIn * fadeOut * (P.free[i] ? 0.55 : 0.36);
        if (morph > 0) a = a * (1 - morph) + (0.72 + P.alpha[i] * 0.25) * morph;
        // 靠近标题与边缘时淡出，保持标题干净
        const tFade = morph > 0.3 ? 1 : (textLimit - y) / 0.05;
        if (tFade < 1) a *= Math.max(0, tFade);
        const eFade = Math.min(x - 0.02, 0.98 - x, y - 0.02) / 0.04;
        if (eFade < 1) a *= Math.max(0, eFade);
        if (a <= 0.01) continue;
        let s = P.size[i] * scale * (P.free[i] ? 1 + (life / maxLife) * 0.8 : 1);
        if (morph > 0) s = s * (1 - morph) + 0.0095 * scale * morph;
        ctx.globalAlpha = a;
        ctx.drawImage(P.sprite[i], x * scale - s / 2, y * scale - s / 2, s, s);
      }
      ctx.globalAlpha = 1;
    }

    inst.render = function (t, dt) {
      if (!inst.ready || inst.destroyed) return;
      resizeIfNeeded();
      if (inst.w < 2 || inst.h < 2) return;

      // 位于环背面的卡片降频渲染，节省性能
      const depth = parseFloat(card.dataset.depth || "1");
      const isBack = depth < -0.15;
      if (isBack && inst.converging) {
        inst.hover = false;
        stopConverge();
      }
      if (isBack) {
        inst.frameSkip = (inst.frameSkip + 1) % 2;
        if (inst.frameSkip !== 0) return;
        dt *= 2;
      }
      step(t, Math.min(dt, 0.08));
      draw(t, isBack);
    };

    function onEnter() {
      inst.hover = true;
      startConverge();
    }
    function onLeave() {
      inst.hover = false;
      inst.pointerActive = false;
      stopConverge();
    }
    function onMove(e) {
      const rect = frame.getBoundingClientRect();
      if (rect.width < 2 || !inst.data) return;
      inst.mx = (e.clientX - rect.left) / rect.width;
      inst.my = ((e.clientY - rect.top) / rect.height) * inst.data.aspect;
      inst.pointerActive = true;
    }

    frame.addEventListener("pointerenter", onEnter);
    frame.addEventListener("pointerleave", onLeave);
    frame.addEventListener("pointermove", onMove);

    getAnalysis(src)
      .then((data) => {
        if (inst.destroyed) return;
        inst.data = data;
        buildParticles(data);
        inst.ready = true;
        frame.classList.add("ink-ready");
        if (inst.hover && inst.icon) startConverge();
        instances.add(inst);
        ensureLoop();
      })
      .catch((err) => {
        // file:// 或跨域图片无法读取像素：保留静态图片
        canvas.remove();
        frame.classList.add("ink-fallback");
        if (window.console && console.info) {
          console.info("[InkParticles] 已降级为静态图片：", err && err.message ? err.message : err);
        }
      });

    return {
      canConverge() {
        return inst.ready && !!inst.icon && inst.count > 0;
      },
      converge() {
        if (!this.canConverge()) return Promise.resolve();
        if (!inst.converging) {
          assignTargets();
          inst.converging = true;
          inst.morphTime = 0;
          inst.pointerActive = false;
        }
        return new Promise((resolve) => setTimeout(resolve, 1500));
      },
      destroy() {
        inst.destroyed = true;
        instances.delete(inst);
        frame.removeEventListener("pointerenter", onEnter);
        frame.removeEventListener("pointerleave", onLeave);
        frame.removeEventListener("pointermove", onMove);
        canvas.remove();
        frame.classList.remove("ink-ready");
      }
    };
  }

  // --------------------------------------------------------------------------
  // 全局共享动画循环
  // --------------------------------------------------------------------------
  let rafId = null;
  let lastTime = 0;

  function loop(now) {
    if (instances.size === 0) {
      rafId = null;
      return;
    }
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;
    if (!document.hidden) {
      const t = now / 1000;
      instances.forEach((inst) => inst.render(t, dt));
    }
    rafId = window.requestAnimationFrame(loop);
  }

  function ensureLoop() {
    if (rafId === null) {
      lastTime = performance.now();
      rafId = window.requestAnimationFrame(loop);
    }
  }

  window.InkParticles = { attach };
})();
