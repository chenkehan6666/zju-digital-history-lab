/**
 * ============================================================================
 * 3D WebGL 真实丝绸布料网格模拟 (HeroCloth3D)
 * ----------------------------------------------------------------------------
 * 灵感源自 Woven ATLAS 3D 布料交互：
 * - 构建 64×40 细分 3D 顶点网格，实时计算布料在三维空间中的起伏高度 z(u,v,t)
 * - 剔除纯白背景像素（绝不在白底上产生灰斑），仅对真实丝绸织带进行 3D 变形与法线光照
 * - 具备柔和持续微风垂坠 + 鼠标悬停/拂动时的物理按压凹陷与丝绸波纹 + 缎面高光与菲涅尔光泽
 * ============================================================================
 */
(function () {
  "use strict";

  const VERT_SRC = `
    attribute vec2 a_uv;

    uniform float u_time;
    uniform vec2 u_mouse;
    uniform vec2 u_vel;
    uniform float u_hover;
    uniform float u_aspect;

    varying vec2 v_uv;
    varying vec3 v_normal;
    varying float v_height;

    float clothZ(vec2 uv) {
      float t = u_time;
      // 1) 轻柔真实的微风悬垂 3D 大褶皱（让布料轮廓本身产生立体飘动）
      float w1 = sin(uv.x * 4.4 + uv.y * 2.5 - t * 1.15) * 0.055;
      float w2 = cos(uv.x * 2.6 - uv.y * 4.1 + t * 0.82) * 0.036;
      float w3 = sin((uv.x * 7.2 + uv.y * 5.2) - t * 1.65) * 0.014;
      float ambient = w1 + w2 + w3;

      // 2) 鼠标触碰/拂动时的局部 3D 按压与推拉波浪
      vec2 p = vec2(uv.x * u_aspect, uv.y);
      vec2 m = vec2(u_mouse.x * u_aspect, u_mouse.y);
      vec2 diff = p - m;
      float dist = length(diff);

      float dimple = -exp(-dist * dist * 11.0) * 0.11 * u_hover;
      float ripple = sin(dist * 18.0 - t * 4.6) * exp(-dist * dist * 5.2) * 0.045 * u_hover;

      float vLen = length(u_vel);
      float wake = 0.0;
      if (vLen > 0.0005) {
        vec2 vDir = u_vel / vLen;
        float along = dot(diff, vDir);
        wake = sin(along * 22.0 - t * 5.0) * exp(-dist * dist * 6.0) * min(vLen * 18.0, 1.2) * 0.055 * u_hover;
      }

      // 左侧固定衔接更平滑，右侧布摆自由起伏幅度更大
      float drapeMask = smoothstep(0.18, 0.55, uv.x);
      return (ambient + dimple + ripple + wake) * (0.45 + 0.55 * drapeMask);
    }

    void main() {
      v_uv = a_uv;

      float eps = 0.012;
      float zC = clothZ(a_uv);
      float zX = clothZ(a_uv + vec2(eps, 0.0));
      float zY = clothZ(a_uv + vec2(0.0, eps));

      float dzdx = (zX - zC) / eps;
      float dzdy = (zY - zC) / eps;

      // 真实 3D 顶点法线
      v_normal = normalize(vec3(-dzdx * 0.72, dzdy * 0.72, 1.0));
      v_height = zC;

      // 转换到 NDC 并做轻量 3D 透视投影，让布料边缘真正随高度伸缩起伏
      vec2 ndc = vec2(a_uv.x * 2.0 - 1.0, 1.0 - a_uv.y * 2.0);
      // 伴随 z 高度的轻微 XY 物理收拢（真实布料起皱时会略微收缩）
      ndc.x += dzdx * 0.012;
      ndc.y -= dzdy * 0.012;

      float persp = 1.0 / (1.0 - zC * 0.52);
      gl_Position = vec4(ndc * persp, -zC * 0.2, 1.0);
    }
  `;

  const FRAG_SRC = `
    precision mediump float;

    uniform sampler2D u_tex;
    uniform vec2 u_res;
    uniform vec2 u_imgRes;

    varying vec2 v_uv;
    varying vec3 v_normal;
    varying float v_height;

    vec2 coverUV(vec2 uv) {
      float canvasRatio = u_res.x / max(1.0, u_res.y);
      float imgRatio = u_imgRes.x / max(1.0, u_imgRes.y);
      vec2 scale = vec2(1.0);
      if (imgRatio > canvasRatio) {
        scale.x = canvasRatio / imgRatio;
      } else {
        scale.y = imgRatio / canvasRatio;
      }
      // 靠右对齐，完整呈现右侧丝绸织带
      vec2 centered = (uv - vec2(1.0, 0.5)) * scale + vec2(1.0, 0.5);
      return centered;
    }

    void main() {
      vec2 suv = coverUV(v_uv);
      if (suv.x < 0.0 || suv.x > 1.0 || suv.y < 0.0 || suv.y > 1.0) {
        discard;
      }

      vec4 texCol = texture2D(u_tex, suv);

      // 精准剔除纯白底色，彻底杜绝白底产生灰斑
      float minCh = min(texCol.r, min(texCol.g, texCol.b));
      float maxCh = max(texCol.r, max(texCol.g, texCol.b));
      float chroma = maxCh - minCh;
      float bgMask = smoothstep(0.955, 0.992, minCh) * (1.0 - smoothstep(0.01, 0.04, chroma));
      float alpha = 1.0 - bgMask;
      if (alpha < 0.01) {
        discard;
      }

      // 工作室级丝绸 3D 光照：柔和包裹漫反射 + 丝缎高光 + 菲涅尔边缘光泽
      vec3 N = normalize(v_normal);
      vec3 L1 = normalize(vec3(-0.38, 0.52, 0.76));
      vec3 L2 = normalize(vec3(0.55, -0.30, 0.78));
      vec3 V = vec3(0.0, 0.0, 1.0);
      vec3 H1 = normalize(L1 + V);
      vec3 H2 = normalize(L2 + V);

      float diff1 = max(dot(N, L1), 0.0);
      float diff2 = max(dot(N, L2), 0.0);
      float shade = 0.80 + 0.16 * diff1 + 0.09 * diff2 + v_height * 0.45;

      float spec1 = pow(max(dot(N, H1), 0.0), 26.0) * 0.24;
      float spec2 = pow(max(dot(N, H2), 0.0), 18.0) * 0.10;
      float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.4) * 0.14;

      vec3 lit = texCol.rgb * shade + vec3(spec1 + spec2 + fresnel);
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
        const u = x / cols;
        verts.push(u, v);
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

    const grid = buildGrid(64, 40);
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
    const uMouse = gl.getUniformLocation(prog, "u_mouse");
    const uVel = gl.getUniformLocation(prog, "u_vel");
    const uHover = gl.getUniformLocation(prog, "u_hover");
    const uAspect = gl.getUniformLocation(prog, "u_aspect");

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

    let isHover = false;
    let hoverAmt = 0;
    let mx = 0.72;
    let my = 0.5;
    let tmx = 0.72;
    let tmy = 0.5;
    let vx = 0;
    let vy = 0;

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

    function tick(now) {
      if (destroyed || !ready) {
        rafId = null;
        return;
      }
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      if (!document.hidden) {
        elapsed += dt;
        const targetHover = isHover ? 1.0 : 0.0;
        hoverAmt += (targetHover - hoverAmt) * Math.min(1, dt * 3.5);

        const prevMx = mx;
        const prevMy = my;
        mx += (tmx - mx) * Math.min(1, dt * 7.5);
        my += (tmy - my) * Math.min(1, dt * 7.5);

        const curVx = (mx - prevMx) / Math.max(dt, 0.008);
        const curVy = (my - prevMy) / Math.max(dt, 0.008);
        vx += (curVx * 0.06 - vx) * Math.min(1, dt * 6.0);
        vy += (curVy * 0.06 - vy) * Math.min(1, dt * 6.0);
        vx *= Math.max(0, 1 - dt * 2.8);
        vy *= Math.max(0, 1 - dt * 2.8);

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
          gl.uniform2f(uMouse, mx, my);
          gl.uniform2f(uVel, vx, vy);
          gl.uniform1f(uHover, hoverAmt);
          gl.uniform1f(uAspect, w / Math.max(1, h));

          gl.drawElements(gl.TRIANGLES, grid.indices.length, gl.UNSIGNED_SHORT, 0);
        }
      }

      rafId = window.requestAnimationFrame(tick);
    }

    function updatePointer(e) {
      const rect = stage.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2) return;
      tmx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      tmy = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    }

    function onEnter(e) {
      isHover = true;
      updatePointer(e);
    }

    function onMove(e) {
      isHover = true;
      updatePointer(e);
    }

    function onLeave() {
      isHover = false;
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
        gl.deleteBuffer(vbo);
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
