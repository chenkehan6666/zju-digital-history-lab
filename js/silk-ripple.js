/**
 * ============================================================================
 * 丝绸褶皱动效 (SilkRipple)
 * ----------------------------------------------------------------------------
 * 使用轻量 WebGL1 着色器，为卡片图片增加真实丝绸布料褶皱与缎面光泽：
 *   - 静止时保持清晰原图，不消耗渲染资源；
 *   - 鼠标移入并滑过图片时，丝绸顺着指针方向轻柔起皱、荡漾出流动波纹，
 *     并在褶皱脊线处呈现柔和的丝缎高光与阴影；
 *   - 鼠标移出后，褶皱平滑抚平，动画循环自动休眠。
 *
 * 用法：
 *   const handle = window.SilkRipple.attach(frameElement, imgElement);
 *   handle.destroy();
 * ============================================================================
 */
(function () {
  "use strict";

  const VERT_SRC = `
    attribute vec2 a_pos;
    varying vec2 v_uv;
    void main() {
      v_uv = a_pos * 0.5 + 0.5;
      v_uv.y = 1.0 - v_uv.y;
      gl_Position = vec4(a_pos, 0.0, 1.0);
    }
  `;

  const FRAG_SRC = `
    precision mediump float;

    uniform sampler2D u_tex;
    uniform vec2 u_res;
    uniform vec2 u_imgRes;
    uniform vec2 u_mouse;
    uniform vec2 u_vel;
    uniform float u_time;
    uniform float u_intensity;
    uniform float u_seed;

    varying vec2 v_uv;

    // 丝绸高度场：多层斜向柔性褶皱 + 跟随指针的局部丝绸涟漪
    float silkHeight(vec2 uv) {
      float t = u_time;
      vec2 aspect = vec2(u_res.x / max(1.0, u_res.y), 1.0);
      vec2 p = uv * aspect;
      vec2 m = u_mouse * aspect;

      // 1) 大幅自然垂坠斜向褶皱（缓慢流动）
      float diag1 = p.x * 3.8 + p.y * 2.6;
      float diag2 = p.x * 2.2 - p.y * 4.1;
      float fold1 = sin(diag1 - t * 1.15 + u_seed + sin(p.y * 2.4 + t * 0.55) * 0.65);
      float fold2 = sin(diag2 + t * 0.85 - u_seed * 0.7 + cos(p.x * 2.7 - t * 0.45) * 0.55) * 0.52;

      // 2) 细腻次级丝纹褶皱
      float fine = sin((p.x * 6.5 + p.y * 4.8) - t * 1.65 + fold1 * 0.9) * 0.22;

      // 3) 鼠标局部触碰与拂动形成的丝绸聚拢波纹
      vec2 diff = p - m;
      float dist = length(diff);
      float falloff = exp(-dist * dist * 4.2);
      float wake = sin(dist * 14.0 - t * 3.4) * falloff * 0.72;

      // 沿鼠标滑动方向的拖拽褶皱
      float vLen = length(u_vel);
      float dragWave = 0.0;
      if (vLen > 0.0005) {
        vec2 vDir = u_vel / vLen;
        float proj = dot(diff, vDir);
        dragWave = sin(proj * 16.0 - t * 4.2) * exp(-dist * dist * 3.2) * min(vLen * 22.0, 1.0) * 0.65;
      }

      // 靠近指针处褶皱更立体，边缘自然柔和过渡
      float localBoost = 0.58 + 0.55 * exp(-dist * dist * 1.8);
      return (fold1 * 0.62 + fold2 * 0.48 + fine) * localBoost + wake + dragWave;
    }

    // 保持 object-fit: cover 映射，防止任意尺寸图片变形
    vec2 coverUV(vec2 uv) {
      float canvasRatio = u_res.x / max(1.0, u_res.y);
      float imgRatio = u_imgRes.x / max(1.0, u_imgRes.y);
      vec2 scale = vec2(1.0);
      if (imgRatio > canvasRatio) {
        scale.x = canvasRatio / imgRatio;
      } else {
        scale.y = imgRatio / canvasRatio;
      }
      return (uv - 0.5) * scale + 0.5;
    }

    void main() {
      if (u_intensity <= 0.001) {
        gl_FragColor = texture2D(u_tex, clamp(coverUV(v_uv), 0.001, 0.999));
        return;
      }

      // 边缘轻微衰减，避免画框最外缘出现拉扯感
      vec2 edge = min(v_uv, 1.0 - v_uv);
      float edgeMask = smoothstep(0.0, 0.06, min(edge.x, edge.y));
      float strength = u_intensity * (0.35 + 0.65 * edgeMask);

      float eps = 0.006;
      float hC = silkHeight(v_uv);
      float hX = silkHeight(v_uv + vec2(eps, 0.0));
      float hY = silkHeight(v_uv + vec2(0.0, eps));
      float dhdx = (hX - hC) / eps;
      float dhdy = (hY - hC) / eps;

      // 像素折射/布面起伏位移（增强真实丝绸流动感）
      vec2 offset = vec2(dhdx, dhdy) * 0.0036 * strength;
      vec2 sampleUV = clamp(coverUV(v_uv + offset), 0.001, 0.999);
      vec4 col = texture2D(u_tex, sampleUV);

      // 由褶皱梯度构建丝绸表面法线，计算柔和明暗与缎面高光
      vec3 N = normalize(vec3(-dhdx * 0.105 * strength, -dhdy * 0.105 * strength, 1.0));
      vec3 L = normalize(vec3(-0.35, -0.52, 0.78));
      vec3 V = vec3(0.0, 0.0, 1.0);
      vec3 H = normalize(L + V);

      float diff = dot(N, L);
      float baseDiff = dot(vec3(0.0, 0.0, 1.0), L);
      float shade = (diff - baseDiff) * 0.22; // 褶皱谷底柔暗、脊峰微亮

      // 丝绸特有的珠光缎面高光
      float spec = pow(max(dot(N, H), 0.0), 16.0);
      float baseSpec = pow(max(dot(vec3(0.0, 0.0, 1.0), H), 0.0), 16.0);
      float sheen = max(0.0, spec - baseSpec * 0.85) * 0.24 * strength;

      vec3 rgb = col.rgb * (1.0 + shade) + vec3(1.0, 0.99, 0.97) * sheen;
      gl_FragColor = vec4(clamp(rgb, 0.0, 1.0), col.a);
    }
  `;

  const reducedMotion =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const activeInstances = new Set();
  let rafId = null;
  let lastTime = 0;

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

  function loop(now) {
    if (activeInstances.size === 0) {
      rafId = null;
      return;
    }
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;
    if (!document.hidden) {
      activeInstances.forEach((inst) => inst.tick(dt));
    }
    if (activeInstances.size > 0) {
      rafId = window.requestAnimationFrame(loop);
    } else {
      rafId = null;
    }
  }

  function ensureLoop() {
    if (rafId === null && activeInstances.size > 0) {
      lastTime = performance.now();
      rafId = window.requestAnimationFrame(loop);
    }
  }

  function attach(frame, img, options) {
    if (!frame || !img) return { destroy() {} };
    const opts = options || {};
    const isContinuous = Boolean(opts.continuous);
    const baseIntensity = typeof opts.baseIntensity === "number" ? opts.baseIntensity : (isContinuous ? 0.65 : 0.0);
    const hoverIntensity = typeof opts.hoverIntensity === "number" ? opts.hoverIntensity : (isContinuous ? 1.35 : 1.0);
    const listenEl = opts.listenEl || frame;

    const canvas = document.createElement("canvas");
    canvas.className = "wheel-silk-canvas";
    canvas.setAttribute("aria-hidden", "true");
    frame.appendChild(canvas);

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

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    );

    const locPos = gl.getAttribLocation(prog, "a_pos");
    const uTex = gl.getUniformLocation(prog, "u_tex");
    const uRes = gl.getUniformLocation(prog, "u_res");
    const uImgRes = gl.getUniformLocation(prog, "u_imgRes");
    const uMouse = gl.getUniformLocation(prog, "u_mouse");
    const uVel = gl.getUniformLocation(prog, "u_vel");
    const uTime = gl.getUniformLocation(prog, "u_time");
    const uIntensity = gl.getUniformLocation(prog, "u_intensity");
    const uSeed = gl.getUniformLocation(prog, "u_seed");

    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    const inst = {
      destroyed: false,
      ready: false,
      hover: false,
      intensity: 0,
      time: 0,
      seed: Math.random() * 12,
      mx: 0.5,
      my: 0.5,
      tmx: 0.5,
      tmy: 0.5,
      vx: 0,
      vy: 0,
      w: 0,
      h: 0,
      dpr: 1,
      imgW: 16,
      imgH: 9,
      tick: null
    };

    function uploadTexture() {
      if (inst.destroyed || !img.complete || img.naturalWidth === 0) return;
      try {
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
        inst.imgW = img.naturalWidth;
        inst.imgH = img.naturalHeight;
        inst.ready = true;
        if (inst.hover || isContinuous) wake();
      } catch (e) {
        // file:// 下无权读取本地像素，静默降级为静态图片
        cleanupGL();
      }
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

    function draw() {
      if (!inst.ready || inst.destroyed) return;
      resizeIfNeeded();
      if (inst.w < 2 || inst.h < 2) return;

      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.useProgram(prog);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.enableVertexAttribArray(locPos);
      gl.vertexAttribPointer(locPos, 2, gl.FLOAT, false, 0, 0);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(uTex, 0);
      gl.uniform2f(uRes, inst.w, inst.h);
      gl.uniform2f(uImgRes, inst.imgW, inst.imgH);
      gl.uniform2f(uMouse, inst.mx, inst.my);
      gl.uniform2f(uVel, inst.vx, inst.vy);
      gl.uniform1f(uTime, inst.time);
      gl.uniform1f(uIntensity, inst.intensity);
      gl.uniform1f(uSeed, inst.seed);

      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }

    inst.tick = function (dt) {
      if (inst.destroyed || !inst.ready) {
        activeInstances.delete(inst);
        return;
      }

      const target = inst.hover
        ? (reducedMotion ? Math.min(0.45, hoverIntensity) : hoverIntensity)
        : (reducedMotion ? Math.min(0.25, baseIntensity) : baseIntensity);
      const rate = inst.hover ? 2.8 : 1.4;
      inst.intensity += (target - inst.intensity) * Math.min(1, dt * rate);

      const prevMx = inst.mx;
      const prevMy = inst.my;
      const follow = Math.min(1, dt * 6.5);
      inst.mx += (inst.tmx - inst.mx) * follow;
      inst.my += (inst.tmy - inst.my) * follow;

      const curVx = (inst.mx - prevMx) / Math.max(dt, 0.008);
      const curVy = (inst.my - prevMy) / Math.max(dt, 0.008);
      const vLerp = Math.min(1, dt * 5.0);
      inst.vx += (curVx * 0.06 - inst.vx) * vLerp;
      inst.vy += (curVy * 0.06 - inst.vy) * vLerp;
      inst.vx *= Math.max(0, 1 - dt * 2.5);
      inst.vy *= Math.max(0, 1 - dt * 2.5);

      inst.time += dt * (reducedMotion ? 0.4 : 1.0);

      draw();

      if (!isContinuous && !inst.hover && inst.intensity < 0.004) {
        inst.intensity = 0;
        canvas.classList.remove("is-active");
        activeInstances.delete(inst);
      }
    };

    function wake() {
      if (inst.destroyed || !inst.ready) return;
      canvas.classList.add("is-active");
      activeInstances.add(inst);
      ensureLoop();
    }

    function updatePointer(e) {
      const rect = frame.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2) return;
      inst.tmx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      inst.tmy = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    }

    function onEnter(e) {
      inst.hover = true;
      updatePointer(e);
      inst.mx = inst.tmx;
      inst.my = inst.tmy;
      wake();
    }

    function onMove(e) {
      if (!inst.hover) {
        inst.hover = true;
        wake();
      }
      updatePointer(e);
    }

    function onLeave() {
      inst.hover = false;
    }

    function cleanupGL() {
      inst.destroyed = true;
      activeInstances.delete(inst);
      listenEl.removeEventListener("pointerenter", onEnter);
      listenEl.removeEventListener("pointermove", onMove);
      listenEl.removeEventListener("pointerleave", onLeave);
      img.removeEventListener("load", uploadTexture);
      try {
        gl.deleteTexture(tex);
        gl.deleteBuffer(buf);
        gl.deleteProgram(prog);
      } catch (_) {}
      canvas.remove();
    }

    listenEl.addEventListener("pointerenter", onEnter);
    listenEl.addEventListener("pointermove", onMove);
    listenEl.addEventListener("pointerleave", onLeave);

    if (img.complete && img.naturalWidth > 0) {
      uploadTexture();
    } else {
      img.addEventListener("load", uploadTexture);
    }

    return {
      destroy: cleanupGL
    };
  }

  window.SilkRipple = { attach };
})();
