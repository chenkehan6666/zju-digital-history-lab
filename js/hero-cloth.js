/**
 * ============================================================================
 * 轻盈薄纱物理模拟 (HeroCloth3D · Weightless Gossamer Veil)
 * ----------------------------------------------------------------------------
 * - 低阻尼、近乎无重量的薄纱 Verlet 物理网格：轻柔飘逸、缓慢悬停舒展
 * - 鼠标轻拂产生微妙的空气扰动；每一次点击随机触发不同形态的轻盈飘动
 *   （斜风轻扬 / 帘角微卷 / 轻羽扩散 / 柔旋微拂 / 整幅轻浮）与随机光影角度
 * ============================================================================
 */
(function () {
  "use strict";

  const VERT_SRC = `
    attribute vec3 a_pos;
    attribute vec3 a_normal;
    attribute vec2 a_uv;

    varying vec2 v_uv;
    varying vec3 v_normal;
    varying float v_z;

    void main() {
      v_uv = a_uv;
      v_normal = a_normal;
      v_z = a_pos.z;

      float persp = 1.0 / (1.0 - a_pos.z * 0.42);
      gl_Position = vec4(a_pos.xy * persp, -a_pos.z * 0.2, 1.0);
    }
  `;

  const FRAG_SRC = `
    precision mediump float;

    uniform sampler2D u_tex;
    uniform vec2 u_res;
    uniform vec2 u_imgRes;
    uniform vec3 u_lightDir;

    varying vec2 v_uv;
    varying vec3 v_normal;
    varying float v_z;

    vec2 coverUV(vec2 uv) {
      float canvasRatio = u_res.x / max(1.0, u_res.y);
      float imgRatio = u_imgRes.x / max(1.0, u_imgRes.y);
      vec2 scale = vec2(1.0);
      if (imgRatio > canvasRatio) {
        scale.x = canvasRatio / imgRatio;
      } else {
        scale.y = imgRatio / canvasRatio;
      }
      return (uv - vec2(1.0, 0.5)) * scale + vec2(1.0, 0.5);
    }

    void main() {
      vec2 suv = coverUV(v_uv);
      if (suv.x < 0.0 || suv.x > 1.0 || suv.y < 0.0 || suv.y > 1.0) {
        discard;
      }

      vec4 texCol = texture2D(u_tex, suv);

      // 剔除纯白底色，仅保留薄纱本体
      float minCh = min(texCol.r, min(texCol.g, texCol.b));
      float maxCh = max(texCol.r, max(texCol.g, texCol.b));
      float chroma = maxCh - minCh;
      float bgMask = smoothstep(0.955, 0.992, minCh) * (1.0 - smoothstep(0.01, 0.04, chroma));
      float alpha = (1.0 - bgMask) * 0.92;
      if (alpha < 0.01) {
        discard;
      }

      // 窗帘薄纱背光透亮感：顶部垂挂，鼓起的纱面与折痕边缘透出柔白微光
      vec3 N = normalize(v_normal);
      vec3 L = normalize(u_lightDir);
      vec3 V = vec3(0.0, 0.0, 1.0);

      float ndl = dot(N, L);
      float wrapDiff = clamp((ndl + 0.52) / 1.52, 0.0, 1.0);
      float shade = 0.84 + 0.18 * wrapDiff + v_z * 0.28;

      // 薄纱迎风鼓起处的背光边缘微亮（类似窗前薄纱透光感）
      float sheerRim = pow(1.0 - max(dot(N, V), 0.0), 2.2) * 0.24;

      vec3 lit = texCol.rgb * shade + vec3(sheerRim);
      gl_FragColor = vec4(clamp(lit, 0.0, 1.0), alpha);
    }
  `;

  function compileShader(gl, type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      gl.deleteShader(sh);
      return null;
    }
    return sh;
  }

  function createProgram(gl) {
    const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
    if (!vs || !fs) return null;
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl.deleteProgram(prog);
      return null;
    }
    return prog;
  }

  function attach(stage, img, listenEl) {
    if (!stage || !img) return { destroy() {} };
    const targetEl = listenEl || stage;

    const canvas = document.createElement("canvas");
    canvas.className = "hero-cloth-canvas";
    canvas.setAttribute("aria-hidden", "true");
    stage.appendChild(canvas);

    const gl = canvas.getContext("webgl", {
      alpha: true,
      antialias: true,
      premultipliedAlpha: false
    });
    if (!gl) {
      canvas.remove();
      return { destroy() {} };
    }

    const prog = createProgram(gl);
    if (!prog) {
      canvas.remove();
      return { destroy() {} };
    }

    const COLS = 32;
    const ROWS = 20;
    const stride = COLS + 1;
    const numVerts = stride * (ROWS + 1);

    const homeX = new Float32Array(numVerts);
    const homeY = new Float32Array(numVerts);
    const pos = new Float32Array(numVerts * 3);
    const prev = new Float32Array(numVerts * 3);
    const normals = new Float32Array(numVerts * 3);
    const uvs = new Float32Array(numVerts * 2);

    for (let y = 0; y <= ROWS; y++) {
      const v = y / ROWS;
      const ny = 1.0 - v * 2.0;
      for (let x = 0; x <= COLS; x++) {
        const u = x / COLS;
        const nx = u * 2.0 - 1.0;
        const idx = y * stride + x;
        homeX[idx] = nx;
        homeY[idx] = ny;
        pos[idx * 3] = nx;
        pos[idx * 3 + 1] = ny;
        pos[idx * 3 + 2] = 0;
        prev[idx * 3] = nx;
        prev[idx * 3 + 1] = ny;
        prev[idx * 3 + 2] = 0;
        normals[idx * 3] = 0;
        normals[idx * 3 + 1] = 0;
        normals[idx * 3 + 2] = 1;
        uvs[idx * 2] = u;
        uvs[idx * 2 + 1] = v;
      }
    }

    const restX = 2.0 / COLS;
    const restY = 2.0 / ROWS;
    const restDiag = Math.hypot(restX, restY);
    const constraints = [];
    for (let y = 0; y <= ROWS; y++) {
      for (let x = 0; x <= COLS; x++) {
        const i = y * stride + x;
        if (x < COLS) constraints.push([i, i + 1, restX]);
        if (y < ROWS) constraints.push([i, i + stride, restY]);
        if (x < COLS && y < ROWS) {
          constraints.push([i, i + stride + 1, restDiag]);
          constraints.push([i + 1, i + stride, restDiag]);
        }
      }
    }

    const indices = [];
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const i0 = y * stride + x;
        const i1 = i0 + 1;
        const i2 = i0 + stride;
        const i3 = i2 + 1;
        indices.push(i0, i2, i1, i1, i2, i3);
      }
    }

    const posBuf = gl.createBuffer();
    const normBuf = gl.createBuffer();
    const uvBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
    gl.bufferData(gl.ARRAY_BUFFER, uvs, gl.STATIC_DRAW);

    const ibo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW);

    const locPos = gl.getAttribLocation(prog, "a_pos");
    const locNorm = gl.getAttribLocation(prog, "a_normal");
    const locUV = gl.getAttribLocation(prog, "a_uv");
    const uTex = gl.getUniformLocation(prog, "u_tex");
    const uRes = gl.getUniformLocation(prog, "u_res");
    const uImgRes = gl.getUniformLocation(prog, "u_imgRes");
    const uLightDir = gl.getUniformLocation(prog, "u_lightDir");

    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    let destroyed = false;
    let ready = false;
    let rafId = null;
    let lastTime = performance.now();
    let elapsed = 0;
    let imgW = 16;
    let imgH = 9;
    let w = 0;
    let h = 0;
    let dpr = 1;

    let pointerInside = false;
    let pxNdc = 0.4;
    let pyNdc = 0.0;
    let prevPxNdc = 0.4;
    let prevPyNdc = 0.0;
    let pvx = 0;
    let pvy = 0;

    // 光照方向平滑插值（每次点击随机微调光影角度，让薄纱呈现不同透光层次）
    let lightX = -0.35;
    let lightY = 0.48;
    let targetLightX = -0.35;
    let targetLightY = 0.48;
    let lastMode = -1;

    function resize() {
      const cw = stage.clientWidth;
      const ch = stage.clientHeight;
      const cdpr = Math.min(window.devicePixelRatio || 1, 2);
      if (cw === w && ch === h && cdpr === dpr) return;
      w = cw;
      h = ch;
      dpr = cdpr;
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(h * dpr));
    }

    // 每一次点击触发随机的轻盈薄纱飘动（5 种无重量微风姿态随机切换 + 随机方向/力度）
    function triggerRandomGossamerGust(cx, cy) {
      let mode = Math.floor(Math.random() * 5);
      if (mode === lastMode) mode = (mode + 1 + Math.floor(Math.random() * 3)) % 5;
      lastMode = mode;

      const sign = Math.random() > 0.5 ? 1 : -1;
      const strength = 0.85 + Math.random() * 0.5;
      const angle = Math.random() * Math.PI * 2;
      const dirX = Math.cos(angle);
      const dirY = Math.sin(angle);

      // 随机微调薄纱透光角度
      targetLightX = -0.55 + Math.random() * 1.1;
      targetLightY = 0.15 + Math.random() * 0.65;

      for (let i = 0; i < numVerts; i++) {
        const i3 = i * 3;
        const x = pos[i3];
        const y = pos[i3 + 1];
        const dx = x - cx;
        const dy = y - cy;
        const dist = Math.hypot(dx, dy);
        const veilMask = x > -0.3 ? Math.min(1, (x + 0.3) / 0.8) : 0.15;

        let ix = 0;
        let iy = 0;
        let iz = 0;

        if (mode === 0) {
          // 1. 轻风斜扬：斜向轻盈托起大片薄纱
          const band = Math.exp(-Math.pow((dx * dirX + dy * dirY) * 1.6, 2));
          ix = dirX * 0.012 * band * strength;
          iy = (0.014 + dirY * 0.008) * band * strength;
          iz = 0.032 * band * sign * strength;
        } else if (mode === 1) {
          // 2. 帘角微卷：从随机一侧卷起轻柔纱浪
          const side = sign > 0 ? Math.max(0, x + 0.1) : Math.max(0, 0.8 - Math.abs(y));
          ix = -sign * 0.014 * side * strength;
          iy = 0.01 * Math.sin(x * 2.5 + angle) * side * strength;
          iz = 0.036 * side * Math.cos(y * 2.0 + angle) * strength;
        } else if (mode === 2) {
          // 3. 轻羽扩散：以点击点为中心向四周无重量浮散
          const env = Math.exp(-dist * dist * 4.5);
          const nx = dist > 0.001 ? dx / dist : dirX;
          const ny = dist > 0.001 ? dy / dist : dirY;
          ix = nx * 0.016 * env * strength;
          iy = ny * 0.016 * env * strength;
          iz = 0.038 * env * sign * strength;
        } else if (mode === 3) {
          // 4. 柔旋微拂：柔和旋转气流拂过薄纱
          const env = Math.exp(-dist * dist * 3.2);
          ix = -dy * 0.022 * sign * env * strength;
          iy = dx * 0.022 * sign * env * strength;
          iz = 0.028 * env * strength;
        } else {
          // 5. 云端浮落：整幅薄纱轻盈前浮再缓缓飘落
          const wave = Math.sin(x * 2.1 + y * 1.4 + angle);
          ix = dirX * 0.008 * strength;
          iy = 0.012 * strength;
          iz = (0.024 + 0.018 * wave) * strength;
        }

        // 通过修改 prev 实现柔和的初速度（Verlet 冲量）
        prev[i3] -= ix * veilMask;
        prev[i3 + 1] -= iy * veilMask;
        prev[i3 + 2] -= iz * veilMask;
      }
    }

    function stepCloth(dt) {
      elapsed += dt;
      // 窗帘薄纱物理：顶部轻挂、下摆自由悬垂，低阻尼慢速大幅 S 形轻盈鼓风飘动
      const damping = 0.964;

      lightX += (targetLightX - lightX) * Math.min(1, dt * 1.6);
      lightY += (targetLightY - lightY) * Math.min(1, dt * 1.6);

      for (let i = 0; i < numVerts; i++) {
        const i3 = i * 3;
        const x = pos[i3];
        const y = pos[i3 + 1];
        const z = pos[i3 + 2];

        const vx = (x - prev[i3]) * damping;
        const vy = (y - prev[i3 + 1]) * damping;
        const vz = (z - prev[i3 + 2]) * damping;

        prev[i3] = x;
        prev[i3 + 1] = y;
        prev[i3 + 2] = z;

        const hx = homeX[i];
        const hy = homeY[i];
        // 顶部 (hy ≈ 1) 像窗帘杆一样温柔固定，越往下摆 (hy → -1) 越自由飘逸
        const hangFactor = Math.pow(Math.max(0, (1.0 - hy) * 0.5), 0.85);
        const homePull = 0.016 + (1.0 - hangFactor) * 0.095;
        const veilWeight = (hx > -0.25 ? Math.min(1, (hx + 0.25) / 0.8) : 0.1) * (0.2 + 0.8 * hangFactor);

        // 缓慢大幅的窗帘穿堂风：S 形鼓起与轻柔左右摆动（明显可见的窗帘飘逸感）
        const breezePhase = elapsed * 0.68;
        const gust = 0.65 + 0.35 * Math.sin(elapsed * 0.27);
        const curtainSwayX = Math.sin(hy * 1.8 - breezePhase) * 0.0024 * veilWeight * gust;
        const curtainBillowZ =
          (Math.sin(hx * 1.9 + hy * 1.4 - breezePhase * 1.05) * 0.0046 +
            Math.cos(hx * 1.1 - hy * 2.1 + breezePhase * 0.62) * 0.0026) *
          veilWeight *
          gust;
        const curtainLiftY = Math.sin(hx * 1.5 - breezePhase * 0.8) * 0.0014 * veilWeight * gust;

        let nx = x + vx + (hx - x) * homePull + curtainSwayX;
        let ny = y + vy + (hy - y) * homePull + curtainLiftY;
        let nz = z + vz + (0 - z) * (homePull * 0.9) + curtainBillowZ;

        // 鼠标像推开窗帘一样拂过薄纱，下摆顺势轻盈扬起
        if (pointerInside) {
          const dx = x - pxNdc;
          const dy = y - pyNdc;
          const d2 = dx * dx + dy * dy;
          if (d2 < 0.38) {
            const influence = Math.exp(-d2 * 7.5) * (0.35 + 0.65 * hangFactor);
            const speed = Math.hypot(pvx, pvy);
            nx += pvx * influence * 0.45;
            ny += pvy * influence * 0.35;
            nz += (-0.014 * influence + speed * 0.22 * influence);
          }
        }

        pos[i3] = nx;
        pos[i3 + 1] = ny;
        pos[i3 + 2] = Math.max(-0.36, Math.min(0.36, nz));
      }

      // 柔和的薄纱张力约束（3 次松弛，比厚棉布更轻盈柔软）
      for (let iter = 0; iter < 3; iter++) {
        for (let c = 0; c < constraints.length; c++) {
          const [a, b, rest] = constraints[c];
          const a3 = a * 3;
          const b3 = b * 3;
          const dx = pos[b3] - pos[a3];
          const dy = pos[b3 + 1] - pos[a3 + 1];
          const dz = pos[b3 + 2] - pos[a3 + 2];
          const dist = Math.sqrt(dx * dx + dy * dy + dz * dz) || 0.0001;
          const diff = ((dist - rest) / dist) * 0.26;
          const ox = dx * diff;
          const oy = dy * diff;
          const oz = dz * diff;
          pos[a3] += ox;
          pos[a3 + 1] += oy;
          pos[a3 + 2] += oz;
          pos[b3] -= ox;
          pos[b3 + 1] -= oy;
          pos[b3 + 2] -= oz;
        }
      }

      for (let y = 0; y <= ROWS; y++) {
        const ym = Math.max(0, y - 1);
        const yp = Math.min(ROWS, y + 1);
        for (let x = 0; x <= COLS; x++) {
          const xm = Math.max(0, x - 1);
          const xp = Math.min(COLS, x + 1);
          const i = y * stride + x;
          const l3 = (y * stride + xm) * 3;
          const r3 = (y * stride + xp) * 3;
          const u3 = (ym * stride + x) * 3;
          const d3 = (yp * stride + x) * 3;

          const tx = pos[r3] - pos[l3];
          const ty = pos[r3 + 1] - pos[l3 + 1];
          const tz = (pos[r3 + 2] - pos[l3 + 2]) * 1.9;

          const bx = pos[d3] - pos[u3];
          const by = pos[d3 + 1] - pos[u3 + 1];
          const bz = (pos[d3 + 2] - pos[u3 + 2]) * 1.9;

          let nx = ty * bz - tz * by;
          let ny = tz * bx - tx * bz;
          let nz = tx * by - ty * bx;
          if (nz < 0) {
            nx = -nx;
            ny = -ny;
            nz = -nz;
          }
          const len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
          normals[i * 3] = nx / len;
          normals[i * 3 + 1] = ny / len;
          normals[i * 3 + 2] = nz / len;
        }
      }

      pvx *= 0.78;
      pvy *= 0.78;
    }

    function draw() {
      resize();
      if (w < 2 || h < 2) return;

      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

      gl.useProgram(prog);

      gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
      gl.bufferData(gl.ARRAY_BUFFER, pos, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(locPos);
      gl.vertexAttribPointer(locPos, 3, gl.FLOAT, false, 0, 0);

      gl.bindBuffer(gl.ARRAY_BUFFER, normBuf);
      gl.bufferData(gl.ARRAY_BUFFER, normals, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(locNorm);
      gl.vertexAttribPointer(locNorm, 3, gl.FLOAT, false, 0, 0);

      gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
      gl.enableVertexAttribArray(locUV);
      gl.vertexAttribPointer(locUV, 2, gl.FLOAT, false, 0, 0);

      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(uTex, 0);
      gl.uniform2f(uRes, w, h);
      gl.uniform2f(uImgRes, imgW, imgH);
      gl.uniform3f(uLightDir, lightX, lightY, 0.8);

      gl.drawElements(gl.TRIANGLES, indices.length, gl.UNSIGNED_SHORT, 0);
    }

    function tick(now) {
      if (destroyed || !ready) {
        rafId = null;
        return;
      }
      const dt = Math.min(0.033, Math.max(0.004, (now - lastTime) / 1000));
      lastTime = now;
      if (!document.hidden) {
        stepCloth(dt);
        draw();
      }
      rafId = window.requestAnimationFrame(tick);
    }

    function uploadTexture() {
      if (destroyed || !img.complete || img.naturalWidth === 0) return;
      try {
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
        imgW = img.naturalWidth;
        imgH = img.naturalHeight;
        ready = true;
        canvas.classList.add("is-ready");
        if (rafId === null) {
          lastTime = performance.now();
          rafId = window.requestAnimationFrame(tick);
        }
      } catch (_) {
        destroy();
      }
    }

    function updatePointer(e) {
      const rect = stage.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2) return;
      const nx = ((e.clientX - rect.left) / rect.width) * 2.0 - 1.0;
      const ny = 1.0 - ((e.clientY - rect.top) / rect.height) * 2.0;
      pvx = Math.max(-0.14, Math.min(0.14, nx - prevPxNdc));
      pvy = Math.max(-0.14, Math.min(0.14, ny - prevPyNdc));
      prevPxNdc = nx;
      prevPyNdc = ny;
      pxNdc = nx;
      pyNdc = ny;
    }

    function onEnter(e) {
      pointerInside = true;
      const rect = stage.getBoundingClientRect();
      if (rect.width > 1 && rect.height > 1) {
        prevPxNdc = ((e.clientX - rect.left) / rect.width) * 2.0 - 1.0;
        prevPyNdc = 1.0 - ((e.clientY - rect.top) / rect.height) * 2.0;
        pxNdc = prevPxNdc;
        pyNdc = prevPyNdc;
      }
    }

    function onMove(e) {
      pointerInside = true;
      updatePointer(e);
    }

    function onLeave() {
      pointerInside = false;
    }

    function onClick(e) {
      const rect = stage.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2) return;
      const nx = ((e.clientX - rect.left) / rect.width) * 2.0 - 1.0;
      const ny = 1.0 - ((e.clientY - rect.top) / rect.height) * 2.0;
      triggerRandomGossamerGust(nx, ny);
    }

    function destroy() {
      destroyed = true;
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      rafId = null;
      targetEl.removeEventListener("pointerenter", onEnter);
      targetEl.removeEventListener("pointermove", onMove);
      targetEl.removeEventListener("pointerleave", onLeave);
      targetEl.removeEventListener("click", onClick);
      img.removeEventListener("load", uploadTexture);
      try {
        gl.deleteTexture(tex);
        gl.deleteBuffer(posBuf);
        gl.deleteBuffer(normBuf);
        gl.deleteBuffer(uvBuf);
        gl.deleteBuffer(ibo);
        gl.deleteProgram(prog);
      } catch (_) {}
      canvas.remove();
    }

    targetEl.addEventListener("pointerenter", onEnter);
    targetEl.addEventListener("pointermove", onMove);
    targetEl.addEventListener("pointerleave", onLeave);
    targetEl.addEventListener("click", onClick);

    if (img.complete && img.naturalWidth > 0) {
      uploadTexture();
    } else {
      img.addEventListener("load", uploadTexture);
    }

    return { destroy };
  }

  window.HeroCloth3D = { attach };
})();
