/**
 * ============================================================================
 * 轻盈窗帘薄纱持续慢飘效果 (HeroCloth3D · Pure Weightless Curtain Drift)
 * ----------------------------------------------------------------------------
 * - 无弹簧 Q 弹抖动、无点击/鼠标拉扯反弹
 * - 纯解析慢动作窗帘风场：顶部轻柔垂挂，中下摆随微风持续、平滑、无重量地舒缓飘动
 * - 精准剔除纯白底色，保留薄纱透光层次与边缘柔光
 * ============================================================================
 */
(function () {
  "use strict";

  const VERT_SRC = `
    attribute vec2 a_uv;

    uniform float u_time;

    varying vec2 v_uv;
    varying vec3 v_normal;
    varying float v_z;

    // 纯平滑解析窗帘飘动场（零弹性抖动，像微风里缓缓吹动的真丝窗纱）
    vec3 curtainDisplace(vec2 uv) {
      float t = u_time;
      // 顶部 (uv.y = 0) 像窗帘杆轻柔固定，越往下摆 (uv.y -> 1) 飘动幅度越舒展
      float hang = pow(clamp(uv.y, 0.0, 1.0), 1.15);
      // 左侧衔接平稳，右侧纱摆自由舒展
      float side = smoothstep(0.16, 0.62, uv.x);
      float mask = (0.18 + 0.82 * hang) * (0.25 + 0.75 * side);

      // 多层极缓慢的大尺度 S 形穿堂微风（慢节奏、无重量、无反弹）
      float breeze = 0.72 + 0.28 * sin(t * 0.28);
      float w1 = sin(uv.x * 2.6 + uv.y * 1.9 - t * 0.58) * 0.068;
      float w2 = cos(uv.x * 1.5 - uv.y * 2.4 + t * 0.41) * 0.038;
      float w3 = sin(uv.x * 4.2 + uv.y * 3.1 - t * 0.82) * 0.014;

      float dz = (w1 + w2 + w3) * mask * breeze;
      // 随鼓风产生的轻柔横向飘摆与微幅托举
      float dx = sin(uv.y * 2.1 - t * 0.46 + uv.x * 1.1) * 0.028 * mask * breeze;
      float dy = cos(uv.x * 1.8 - t * 0.39) * 0.012 * mask * breeze;

      return vec3(dx, dy, dz);
    }

    void main() {
      v_uv = a_uv;

      float eps = 0.015;
      vec3 dC = curtainDisplace(a_uv);
      vec3 dX = curtainDisplace(a_uv + vec2(eps, 0.0));
      vec3 dY = curtainDisplace(a_uv + vec2(0.0, eps));

      float dzdx = (dX.z - dC.z) / eps;
      float dzdy = (dY.z - dC.z) / eps;

      v_normal = normalize(vec3(-dzdx * 0.8, dzdy * 0.8, 1.0));
      v_z = dC.z;

      vec2 ndc = vec2(a_uv.x * 2.0 - 1.0, 1.0 - a_uv.y * 2.0);
      ndc.x += dC.x;
      ndc.y += dC.y;

      float persp = 1.0 / (1.0 - dC.z * 0.44);
      gl_Position = vec4(ndc * persp, -dC.z * 0.2, 1.0);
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

      // 精准剔除纯白背景，仅保留轻盈薄纱本体
      float minCh = min(texCol.r, min(texCol.g, texCol.b));
      float maxCh = max(texCol.r, max(texCol.g, texCol.b));
      float chroma = maxCh - minCh;
      float bgMask = smoothstep(0.955, 0.992, minCh) * (1.0 - smoothstep(0.01, 0.04, chroma));
      float alpha = (1.0 - bgMask) * 0.93;
      if (alpha < 0.01) {
        discard;
      }

      // 柔和自然窗前薄纱透光：平滑明暗过渡 + 纱面微透光边缘
      vec3 N = normalize(v_normal);
      vec3 L = normalize(vec3(-0.32, 0.46, 0.82));
      vec3 V = vec3(0.0, 0.0, 1.0);

      float ndl = dot(N, L);
      float wrapDiff = clamp((ndl + 0.55) / 1.55, 0.0, 1.0);
      float shade = 0.86 + 0.16 * wrapDiff + v_z * 0.24;
      float sheerRim = pow(1.0 - max(dot(N, V), 0.0), 2.3) * 0.20;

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

  function buildGrid(cols, rows) {
    const verts = [];
    const indices = [];
    for (let y = 0; y <= rows; y++) {
      const v = y / rows;
      for (let x = 0; x <= cols; x++) {
        verts.push(x / cols, v);
      }
    }
    const stride = cols + 1;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const i0 = y * stride + x;
        const i1 = i0 + 1;
        const i2 = i0 + stride;
        const i3 = i2 + 1;
        indices.push(i0, i2, i1, i1, i2, i3);
      }
    }
    return {
      verts: new Float32Array(verts),
      indices: new Uint16Array(indices)
    };
  }

  function attach(stage, img) {
    if (!stage || !img) return { destroy() {} };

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

    const grid = buildGrid(56, 36);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, grid.verts, gl.STATIC_DRAW);

    const ibo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, grid.indices, gl.STATIC_DRAW);

    const locUV = gl.getAttribLocation(prog, "a_uv");
    const uTex = gl.getUniformLocation(prog, "u_tex");
    const uRes = gl.getUniformLocation(prog, "u_res");
    const uImgRes = gl.getUniformLocation(prog, "u_imgRes");
    const uTime = gl.getUniformLocation(prog, "u_time");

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

    function tick(now) {
      if (destroyed || !ready) {
        rafId = null;
        return;
      }
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      if (!document.hidden) {
        elapsed += dt;
        resize();
        if (w > 2 && h > 2) {
          gl.viewport(0, 0, canvas.width, canvas.height);
          gl.clearColor(0, 0, 0, 0);
          gl.clear(gl.COLOR_BUFFER_BIT);
          gl.enable(gl.BLEND);
          gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

          gl.useProgram(prog);
          gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
          gl.enableVertexAttribArray(locUV);
          gl.vertexAttribPointer(locUV, 2, gl.FLOAT, false, 0, 0);
          gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);

          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, tex);
          gl.uniform1i(uTex, 0);
          gl.uniform2f(uRes, w, h);
          gl.uniform2f(uImgRes, imgW, imgH);
          gl.uniform1f(uTime, elapsed);

          gl.drawElements(gl.TRIANGLES, grid.indices.length, gl.UNSIGNED_SHORT, 0);
        }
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

    function destroy() {
      destroyed = true;
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      rafId = null;
      img.removeEventListener("load", uploadTexture);
      try {
        gl.deleteTexture(tex);
        gl.deleteBuffer(vbo);
        gl.deleteBuffer(ibo);
        gl.deleteProgram(prog);
      } catch (_) {}
      canvas.remove();
    }

    if (img.complete && img.naturalWidth > 0) {
      uploadTexture();
    } else {
      img.addEventListener("load", uploadTexture);
    }

    return { destroy };
  }

  window.HeroCloth3D = { attach };
})();
