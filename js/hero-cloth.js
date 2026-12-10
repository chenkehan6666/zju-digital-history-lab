/**
 * ============================================================================
 * 真实布料 Verlet 质点-弹簧物理模拟 (HeroCloth3D)
 * ----------------------------------------------------------------------------
 * - 拒绝水波纹与塑料高光，采用真正的 32×20 质点-弹簧布料网格（Verlet 积分 + 弹簧约束）
 * - 鼠标拂过或拖拽布面时，真实推动并拉扯相邻布料质点，形成有张力、有惯性的物理布褶，
 *   松开后自然回弹舒展
 * - 哑光织物柔和光照（根据真实变形网格实时计算法线），并剔除纯白背景绝无灰斑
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

      float persp = 1.0 / (1.0 - a_pos.z * 0.45);
      gl_Position = vec4(a_pos.xy * persp, -a_pos.z * 0.2, 1.0);
    }
  `;

  const FRAG_SRC = `
    precision mediump float;

    uniform sampler2D u_tex;
    uniform vec2 u_res;
    uniform vec2 u_imgRes;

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

      // 精准剔除纯白底色，仅保留真实布料织带
      float minCh = min(texCol.r, min(texCol.g, texCol.b));
      float maxCh = max(texCol.r, max(texCol.g, texCol.b));
      float chroma = maxCh - minCh;
      float bgMask = smoothstep(0.955, 0.992, minCh) * (1.0 - smoothstep(0.01, 0.04, chroma));
      float alpha = 1.0 - bgMask;
      if (alpha < 0.01) {
        discard;
      }

      // 哑光真实布料光照（柔和漫反射褶皱明暗 + 极轻微织物纤维漫散射，无湿亮水波高光）
      vec3 N = normalize(v_normal);
      vec3 L = normalize(vec3(-0.36, 0.48, 0.80));
      vec3 V = vec3(0.0, 0.0, 1.0);

      // Wrap diffuse 模拟织物纤维对光线的柔和散射，褶皱谷底自然变暗、褶皱脊部柔和提亮
      float ndl = dot(N, L);
      float wrapDiff = clamp((ndl + 0.45) / 1.45, 0.0, 1.0);
      float shade = 0.78 + 0.25 * wrapDiff + v_z * 0.32;

      // 极柔和的哑光布料边缘绒感（Oren-Nayar / 织物边缘提亮感，非塑料高光）
      float clothVelvet = pow(1.0 - max(dot(N, V), 0.0), 3.0) * 0.09;

      vec3 lit = texCol.rgb * shade + vec3(clothVelvet);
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

    // 32 × 20 物理布料质点网格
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

    // 弹簧结构约束（水平 + 垂直 + 剪切）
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

    function stepCloth(dt) {
      elapsed += dt;
      const damping = 0.91;
      const homePull = 0.065;

      // 1. Verlet 质点更新（极缓慢自然的微风轻拂 + 鼠标物理推拉布面）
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

        // 缓慢大尺度布料空气轻拂（非水波，仅轻微整体呼吸起伏）
        const hx = homeX[i];
        const hy = homeY[i];
        const clothWeight = hx > -0.25 ? Math.min(1, (hx + 0.25) / 0.85) : 0.08;
        const breezeZ =
          Math.sin(hx * 1.6 + hy * 0.9 - elapsed * 0.72) * 0.0014 * clothWeight;

        let nx = x + vx + (hx - x) * homePull;
        let ny = y + vy + (hy - y) * homePull;
        let nz = z + vz + (0 - z) * (homePull * 1.15) + breezeZ;

        // 鼠标物理触碰与拉扯布面：在触点附近真实推压并拖拽布料产生褶皱
        if (pointerInside) {
          const dx = x - pxNdc;
          const dy = y - pyNdc;
          const d2 = dx * dx + dy * dy;
          if (d2 < 0.24) {
            const influence = Math.exp(-d2 * 14.0);
            // 顺着鼠标移动方向拉扯布料，形成真实布面聚拢与折痕
            nx += pvx * influence * 0.42;
            ny += pvy * influence * 0.42;
            // 按压凹陷 + 边缘微拱起
            nz += (-0.026 * influence + Math.hypot(pvx, pvy) * 0.14 * influence);
          }
        }

        pos[i3] = nx;
        pos[i3 + 1] = ny;
        pos[i3 + 2] = Math.max(-0.26, Math.min(0.26, nz));
      }

      // 2. 弹簧张力松弛（4 次迭代，使相邻布料产生真实的物理拉扯与折叠感）
      for (let iter = 0; iter < 4; iter++) {
        for (let c = 0; c < constraints.length; c++) {
          const [a, b, rest] = constraints[c];
          const a3 = a * 3;
          const b3 = b * 3;
          const dx = pos[b3] - pos[a3];
          const dy = pos[b3 + 1] - pos[a3 + 1];
          const dz = pos[b3 + 2] - pos[a3 + 2];
          const dist = Math.sqrt(dx * dx + dy * dy + dz * dz) || 0.0001;
          const diff = ((dist - rest) / dist) * 0.36;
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

      // 3. 根据变形后的真实 3D 网格计算每个顶点的布料法线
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
          const tz = (pos[r3 + 2] - pos[l3 + 2]) * 2.2;

          const bx = pos[d3] - pos[u3];
          const by = pos[d3 + 1] - pos[u3 + 1];
          const bz = (pos[d3 + 2] - pos[u3 + 2]) * 2.2;

          // 叉乘得到真实布面法线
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

      // 指针速度自然衰减
      pvx *= 0.72;
      pvy *= 0.72;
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
      pvx = Math.max(-0.18, Math.min(0.18, nx - prevPxNdc));
      pvy = Math.max(-0.18, Math.min(0.18, ny - prevPyNdc));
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

    function destroy() {
      destroyed = true;
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      rafId = null;
      targetEl.removeEventListener("pointerenter", onEnter);
      targetEl.removeEventListener("pointermove", onMove);
      targetEl.removeEventListener("pointerleave", onLeave);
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

    if (img.complete && img.naturalWidth > 0) {
      uploadTexture();
    } else {
      img.addEventListener("load", uploadTexture);
    }

    return { destroy };
  }

  window.HeroCloth3D = { attach };
})();
