/**
 * ============================================================================
 * 轻盈窗帘薄纱：持续慢飘 + 丝滑拖拽展开变形 (HeroCloth3D)
 * ----------------------------------------------------------------------------
 * - 常态：纯慢速无重量窗纱飘动，悬停不抖动、绝不 Q 弹
 * - 拖拽（按下鼠标或手指拖动）：顺滑抓取、拉展、变形薄纱，松手后如轻纱落水般无回弹缓慢复位
 * ============================================================================
 */
(function () {
  "use strict";

  const VERT_SRC = `
    attribute vec2 a_uv;

    uniform float u_time;
    uniform vec2 u_grabUV;
    uniform vec2 u_dragDelta;
    uniform float u_dragLift;
    uniform float u_aspect;

    varying vec2 v_uv;
    varying vec3 v_normal;
    varying float v_z;

    vec3 curtainDisplace(vec2 uv) {
      float t = u_time;
      // 1) 常态慢速无重量窗纱飘动
      float hang = pow(clamp(uv.y, 0.0, 1.0), 1.15);
      float side = smoothstep(0.16, 0.62, uv.x);
      float mask = (0.18 + 0.82 * hang) * (0.25 + 0.75 * side);

      float breeze = 0.72 + 0.28 * sin(t * 0.28);
      float w1 = sin(uv.x * 2.6 + uv.y * 1.9 - t * 0.58) * 0.068;
      float w2 = cos(uv.x * 1.5 - uv.y * 2.4 + t * 0.41) * 0.038;
      float w3 = sin(uv.x * 4.2 + uv.y * 3.1 - t * 0.82) * 0.014;

      float dz = (w1 + w2 + w3) * mask * breeze;
      float dx = sin(uv.y * 2.1 - t * 0.46 + uv.x * 1.1) * 0.028 * mask * breeze;
      float dy = cos(uv.x * 1.8 - t * 0.39) * 0.012 * mask * breeze;

      // 2) 拖拽展开与变形（平滑高斯权重，顺手拉开、绝无 Q 弹振荡）
      vec2 p = vec2(uv.x * u_aspect, uv.y);
      vec2 g = vec2(u_grabUV.x * u_aspect, u_grabUV.y);
      vec2 diff = p - g;
      float d2 = dot(diff, diff);

      // 大范围柔性拉展权重 + 局部细致提拉褶皱
      float broad = exp(-d2 * 2.6);
      float foldCrease = sin(dot(diff, normalize(u_dragDelta + vec2(0.0001, 0.0))) * 11.0) * exp(-d2 * 5.0);
      float dragMag = length(u_dragDelta);

      dx += u_dragDelta.x * broad * 1.35;
      dy += u_dragDelta.y * broad * 1.35;
      dz += (u_dragLift * 0.14 * broad + foldCrease * min(dragMag, 0.45) * 0.09);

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

      v_normal = normalize(vec3(-dzdx * 0.85, dzdy * 0.85, 1.0));
      v_z = dC.z;

      vec2 ndc = vec2(a_uv.x * 2.0 - 1.0, 1.0 - a_uv.y * 2.0);
      ndc.x += dC.x;
      ndc.y += dC.y;

      float persp = 1.0 / (1.0 - clamp(dC.z, -0.45, 0.45) * 0.44);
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

      float minCh = min(texCol.r, min(texCol.g, texCol.b));
      float maxCh = max(texCol.r, max(texCol.g, texCol.b));
      float chroma = maxCh - minCh;
      float bgMask = smoothstep(0.955, 0.992, minCh) * (1.0 - smoothstep(0.01, 0.04, chroma));
      float alpha = (1.0 - bgMask) * 0.93;
      if (alpha < 0.01) {
        discard;
      }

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
    const uGrabUV = gl.getUniformLocation(prog, "u_grabUV");
    const uDragDelta = gl.getUniformLocation(prog, "u_dragDelta");
    const uDragLift = gl.getUniformLocation(prog, "u_dragLift");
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

    // 拖拽展开/变形状态（过阻尼丝滑跟随与缓缓复位，零回弹）
    let isDragging = false;
    let grabU = 0.7;
    let grabV = 0.5;
    let startX = 0;
    let startY = 0;
    let targetDX = 0;
    let targetDY = 0;
    let curDX = 0;
    let curDY = 0;
    let curLift = 0;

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

        if (!isDragging) {
          // 松手后缓慢无回弹归位（过阻尼飘落）
          const decay = Math.exp(-dt * 1.45);
          targetDX *= decay;
          targetDY *= decay;
        }
        const follow = isDragging ? Math.min(1, dt * 11.0) : Math.min(1, dt * 3.5);
        curDX += (targetDX - curDX) * follow;
        curDY += (targetDY - curDY) * follow;

        const targetLift = isDragging ? Math.min(1.2, 0.35 + Math.hypot(curDX, curDY) * 1.4) : 0.0;
        curLift += (targetLift - curLift) * Math.min(1, dt * (isDragging ? 7.0 : 2.2));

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
          gl.uniform2f(uGrabUV, grabU, grabV);
          gl.uniform2f(uDragDelta, curDX, curDY);
          gl.uniform1f(uDragLift, curLift);
          gl.uniform1f(uAspect, w / Math.max(1, h));

          gl.drawElements(gl.TRIANGLES, grid.indices.length, gl.UNSIGNED_SHORT, 0);
        }
      }

      rafId = window.requestAnimationFrame(tick);
    }

    function onPointerDown(e) {
      if (e.button !== undefined && e.button !== 0) return;
      const rect = stage.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2) return;
      isDragging = true;
      grabU = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      grabV = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
      startX = e.clientX;
      startY = e.clientY;
      targetDX = 0;
      targetDY = 0;
      stage.classList.add("is-grabbing");
    }

    function onPointerMove(e) {
      if (!isDragging) return;
      const rect = stage.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2) return;
      const rawDX = ((e.clientX - startX) / rect.width) * 1.65;
      const rawDY = -((e.clientY - startY) / rect.height) * 1.65;
      targetDX = Math.max(-0.75, Math.min(0.75, rawDX));
      targetDY = Math.max(-0.65, Math.min(0.65, rawDY));
    }

    function onPointerUp() {
      if (!isDragging) return;
      isDragging = false;
      stage.classList.remove("is-grabbing");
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
      stage.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
      img.removeEventListener("load", uploadTexture);
      try {
        gl.deleteTexture(tex);
        gl.deleteBuffer(vbo);
        gl.deleteBuffer(ibo);
        gl.deleteProgram(prog);
      } catch (_) {}
      canvas.remove();
    }

    stage.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);

    if (img.complete && img.naturalWidth > 0) {
      uploadTexture();
    } else {
      img.addEventListener("load", uploadTexture);
    }

    return { destroy };
  }

  window.HeroCloth3D = { attach };
})();
