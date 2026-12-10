/**
 * 数字历史实验室官网 · 前端渲染与路由交互逻辑
 * 零外部依赖，直接读取 window.SITE_CONTENT 渲染全部 7 个页面
 */

(function () {
  const DATA = window.SITE_CONTENT;
  const appRoot = document.getElementById("appRoot");
  const siteFooter = document.getElementById("siteFooter");
  const siteNav = document.getElementById("siteNav");
  const menuToggle = document.getElementById("menuToggle");
  const detailModal = document.getElementById("detailModal");
  const modalTitle = document.getElementById("modalTitle");
  const modalBody = document.getElementById("modalBody");
  const modalCloseBtn = document.getElementById("modalCloseBtn");
  const toastEl = document.getElementById("toast");

  // 页面筛选状态
  const state = {
    homeTab: "overview", // overview | news | works
    homeFilter: "全部",
    teamTab: "research", // research | partners | students
    exhibitionCat: "全部",
    exhibitionView: "wheel", // wheel | grid
    trainingCat: "全部",
    platformCat: "全部",
    platformSlideIndex: 0,
    platformDetailId: null,
    platformDetailSlideIndex: 0,
    researchType: "全部",
    researchQuery: ""
  };

  // 工具函数：HTML 转义
  function esc(str) {
    if (str === null || str === undefined) return "";
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  // 显示轻提示
  let toastTimer = null;
  function showToast(message) {
    toastEl.textContent = message;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.classList.remove("show");
    }, 2400);
  }

  // 状态徽章样式
  function badgeClass(status) {
    if (status === "已上线" || status === "已正式发布" || status === "报名中" || status === "在研") return "badge-live";
    if (status === "内测中" || status === "筹备中" || status === "原型阶段") return "badge-beta";
    if (status === "开源工具" || status === "公开研究代码") return "badge-open";
    return "badge-ended";
  }

  // Cleo 风格点阵 LED 箭头图标
  function ledArrowSvg(dir = "right") {
    const dotsRight = [
      [5, 2], [7, 4], [9, 6], [11, 8], [9, 10], [7, 12], [5, 14]
    ];
    const dotsLeft = [
      [11, 2], [9, 4], [7, 6], [5, 8], [7, 10], [9, 12], [11, 14]
    ];
    const dots = dir === "left" ? dotsLeft : dotsRight;
    return `
      <svg class="cleo-led-arrow" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
        ${dots.map(([cx, cy]) => `<circle cx="${cx}" cy="${cy}" r="1.15" />`).join("")}
      </svg>
    `;
  }

  // 渲染头部与页脚静态信息
  function initChrome() {
    document.getElementById("headerLabName").textContent = DATA.lab.shortName || DATA.lab.name;
    document.getElementById("headerLabEn").textContent = DATA.lab.englishName;
    document.title = `${DATA.lab.name} · 官方网站`;

    const qrHtml = DATA.lab.wechat.qrImage
      ? `<img src="${esc(DATA.lab.wechat.qrImage)}" alt="微信公众号二维码" />`
      : `<span>公众号二维码<br/>占位</span>`;
    const siteQr = DATA.lab.siteQr || {
      title: "实验室官方网站",
      description: "扫码访问官网，便于讲座展示与转发分享。",
      qrImage: "assets/images/site-qr.png"
    };
    const siteQrHtml = siteQr.qrImage
      ? `<img src="${esc(siteQr.qrImage)}" alt="实验室官方网站二维码" />`
      : `<span>官网二维码<br/>占位</span>`;

    siteFooter.innerHTML = `
      <div class="footer-cleo-wrap">
        <div class="footer-cleo-card">
          <div class="footer-cleo-top">
            <div class="footer-cleo-brand">
              <div class="footer-cleo-logos">
                <img class="footer-scroll-logo" src="assets/images/logo-lab-scroll.png" alt="" aria-hidden="true" />
                <span>${esc(DATA.lab.name)}</span>
              </div>
              <p class="footer-cleo-tagline">让历史文脉与数字智能深度互见。</p>
              <p class="footer-meta">${esc(DATA.lab.affiliation)}</p>
              ${DATA.lab.address ? `<p class="footer-meta">地址：${esc(DATA.lab.address)}</p>` : ""}
              ${DATA.lab.email ? `<p class="footer-meta">邮箱：${esc(DATA.lab.email)}</p>` : ""}
              ${DATA.lab.phone ? `<p class="footer-meta">电话：${esc(DATA.lab.phone)}</p>` : ""}
            </div>
            <div class="footer-cleo-nav">
              <h3 class="footer-title">站点导航</h3>
              <ul class="footer-links">
                <li><a href="#/home" data-nav-reset="home">主页</a></li>
                <li><a href="#/team" data-nav-reset="team">团队介绍</a></li>
                <li><a href="#/platforms" data-nav-reset="platforms">数字平台/工具</a></li>
                <li><a href="#/training" data-nav-reset="training">学术活动/课程</a></li>
                <li><a href="#/exhibitions" data-nav-reset="exhibitions">沉浸展览</a></li>
                <li><a href="#/research" data-nav-reset="research">研究成果</a></li>
                <li><a href="#/funding" data-nav-reset="funding">合作与基金支持</a></li>
                <li><a href="#/guide" data-nav-reset="guide">使用说明</a></li>
              </ul>
            </div>
            <div class="footer-cleo-qrs">
              <h3 class="footer-title">扫码关注与分享</h3>
              <div class="footer-qr-pair">
                <div class="wechat-card">
                  <div class="wechat-qr">${qrHtml}</div>
                  <div>
                    <div class="wechat-name">${esc(DATA.lab.wechat.accountName)}</div>
                    <div class="wechat-desc">${esc(DATA.lab.wechat.description)}</div>
                  </div>
                </div>
                <div class="wechat-card">
                  <div class="wechat-qr">${siteQrHtml}</div>
                  <div>
                    <div class="wechat-name">${esc(siteQr.title)}</div>
                    <div class="wechat-desc">${esc(siteQr.description)}</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
        <div class="footer-cleo-bottom">
          <span>${esc(DATA.lab.copyright)}</span>
          <span><a href="admin.html">管理员登录 / 内容维护</a></span>
        </div>
      </div>
    `;
  }

  // 通用内页头部（AffectUI 面包屑 + 紧凑标题行）
  function renderPageHeader(enLabel, title, intro, countText) {
    return `
      <div class="page-header">
        <div class="container">
          <div class="aui-breadcrumb" aria-label="面包屑导航">
            <a href="#/home">首页</a>
            <span class="aui-breadcrumb-sep">▸</span>
            <span class="aui-breadcrumb-current">${esc(title)}</span>
          </div>
          <div class="page-title-row">
            <h1 class="page-title">${esc(title)}</h1>
            ${countText ? `<span class="page-count-badge">${esc(countText)}</span>` : ""}
          </div>
          <p class="page-intro">${esc(intro)}</p>
        </div>
      </div>
    `;
  }

  // --------------------------------------------------------------------------
  // 页面 1：主页 (Home) —— 全屏极简门户 + 3D 纵向旋转卡片柱
  // --------------------------------------------------------------------------
  let cleanupHomeWheel = null;
  let cleanupHomeHero = null;

  function renderInteractiveLetters(text) {
    return Array.from(text)
      .map((ch) =>
        ch === " "
          ? `<span class="hero-letter-space" aria-hidden="true">&nbsp;</span>`
          : `<span class="hero-letter" tabindex="0">${esc(ch)}</span>`
      )
      .join("");
  }

  function initHomeHero() {
    const hero = document.getElementById("homeHeroStage");
    if (!hero) return;

    const cleanups = [];

    // 1. 字母悬停放大 + 邻近字母弹性涟漪交互 (ZJU / HistDI Lab)
    const lines = hero.querySelectorAll(".hero-word-line");
    lines.forEach((line) => {
      const letters = Array.from(line.querySelectorAll(".hero-letter"));
      const clearStates = () => {
        letters.forEach((el) => {
          el.classList.remove("is-hovered", "is-neighbor");
        });
      };
      const activateAt = (idx) => {
        clearStates();
        if (letters[idx]) letters[idx].classList.add("is-hovered");
        if (letters[idx - 1]) letters[idx - 1].classList.add("is-neighbor");
        if (letters[idx + 1]) letters[idx + 1].classList.add("is-neighbor");
      };
      letters.forEach((el, idx) => {
        const onEnter = () => activateAt(idx);
        const onTouch = () => activateAt(idx);
        el.addEventListener("mouseenter", onEnter);
        el.addEventListener("focus", onEnter);
        el.addEventListener("touchstart", onTouch, { passive: true });
        cleanups.push(() => {
          el.removeEventListener("mouseenter", onEnter);
          el.removeEventListener("focus", onEnter);
          el.removeEventListener("touchstart", onTouch);
        });
      });
      line.addEventListener("mouseleave", clearStates);
      cleanups.push(() => line.removeEventListener("mouseleave", clearStates));
    });

    // 2. 丝绸布料 WebGL 实时波纹 + 跟随鼠标柔和漂浮视差
    const ribbonStage = document.getElementById("heroRibbonStage");
    const ribbonImg = document.getElementById("heroRibbonImg");
    const ribbonFloat = document.getElementById("heroRibbonFloat");

    if (ribbonStage && ribbonImg && window.SilkRipple) {
      const silkHandle = window.SilkRipple.attach(ribbonStage, ribbonImg);
      cleanups.push(() => silkHandle && silkHandle.destroy());
    }

    if (ribbonFloat) {
      let targetX = 0;
      let targetY = 0;
      let curX = 0;
      let curY = 0;
      let rafId = null;

      const onMove = (e) => {
        const rect = hero.getBoundingClientRect();
        const nx = ((e.clientX - rect.left) / Math.max(rect.width, 1) - 0.5) * 2;
        const ny = ((e.clientY - rect.top) / Math.max(rect.height, 1) - 0.5) * 2;
        targetX = nx * 16;
        targetY = ny * 12;
      };
      const onLeave = () => {
        targetX = 0;
        targetY = 0;
      };
      const loop = () => {
        curX += (targetX - curX) * 0.08;
        curY += (targetY - curY) * 0.08;
        ribbonFloat.style.setProperty("--rx", `${(-curY * 0.32).toFixed(2)}deg`);
        ribbonFloat.style.setProperty("--ry", `${(curX * 0.32).toFixed(2)}deg`);
        ribbonFloat.style.setProperty("--tx", `${curX.toFixed(2)}px`);
        ribbonFloat.style.setProperty("--ty", `${curY.toFixed(2)}px`);
        rafId = window.requestAnimationFrame(loop);
      };
      hero.addEventListener("pointermove", onMove);
      hero.addEventListener("pointerleave", onLeave);
      rafId = window.requestAnimationFrame(loop);
      cleanups.push(() => {
        if (rafId !== null) window.cancelAnimationFrame(rafId);
        hero.removeEventListener("pointermove", onMove);
        hero.removeEventListener("pointerleave", onLeave);
      });
    }

    cleanupHomeHero = () => {
      cleanups.forEach((fn) => fn());
      cleanupHomeHero = null;
    };
  }

  function getHomeShowcaseItems() {
    if (DATA.home && Array.isArray(DATA.home.showcase) && DATA.home.showcase.length > 0) {
      return DATA.home.showcase;
    }
    return [
      { id: "team", meta: "01 · 团队介绍", title: "团队介绍", en: "TEAM & PARTNERS", subtitle: "研究团队、产业伙伴与学生团队", route: "team", image: "assets/images/home-cards/team-bg.png", video: "", accent: "ink" },
      { id: "exhibitions", meta: "02 · 沉浸展览", title: "沉浸展览", en: "IMMERSIVE EXHIBITIONS", subtitle: "课程、工作坊与影游宣传片", route: "exhibitions", image: "assets/images/home-cards/exhibitions-bg.png", video: "", accent: "cinnabar" },
      { id: "platforms", meta: "03 · 数字平台/工具", title: "数字平台/工具", en: "DIGITAL PLATFORMS", subtitle: "在线检索系统与开源研究工具", route: "platforms", image: "assets/images/home-cards/platforms-bg.png", video: "", accent: "blue" },
      { id: "research", meta: "04 · 研究成果", title: "研究成果", en: "RESEARCH & PUBLICATIONS", subtitle: "学术论文、数据集与专著报告", route: "research", image: "assets/images/home-cards/research-bg.png", video: "", accent: "ink" },
      { id: "training", meta: "05 · 培训", title: "培训", en: "TRAINING & EVENTS", subtitle: "会议、讲座与实操工作坊", route: "training", image: "assets/images/home-cards/training-bg.png", video: "", accent: "blue" },
      { id: "guide", meta: "06 · 使用说明", title: "使用说明", en: "USER GUIDE & FAQ", subtitle: "访问申请、引用规范与展览预约", route: "guide", image: "assets/images/home-cards/guide-bg.png", video: "", accent: "cinnabar" }
    ];
  }

  function renderHome() {
    const showcase = getHomeShowcaseItems();
    const tab = state.homeTab || "overview";
    const filter = state.homeFilter || "全部";

    const groupMap = {
      team: "研究与团队",
      research: "研究与团队",
      platforms: "平台与展览",
      exhibitions: "平台与展览",
      training: "活动与合作",
      funding: "活动与合作",
      guide: "活动与合作"
    };
    const overviewFilters = ["研究与团队", "平台与展览", "活动与合作"];

    let bodyHtml = "";
    if (tab === "overview") {
      const filteredShowcase =
        filter === "全部"
          ? showcase
          : showcase.filter((item) => groupMap[item.route] === filter);

      bodyHtml = `
        <div class="cleo-pill-bar" role="group" aria-label="板块筛选">
          ${overviewFilters
            .map(
              (f) => `
            <button
              class="cleo-pill ${filter === f ? "is-active" : ""}"
              type="button"
              data-home-filter="${esc(f)}"
              aria-pressed="${filter === f ? "true" : "false"}"
            >${esc(f)}</button>
          `
            )
            .join("")}
        </div>
        <div class="cleo-card-grid">
          ${filteredShowcase
            .map(
              (item) => `
            <a class="cleo-card" href="#/${esc(item.route)}" data-route="${esc(item.route)}">
              <div class="cleo-card-media">
                ${
                  item.image
                    ? `<img src="${esc(item.image)}" alt="${esc(item.title)}" loading="lazy" />`
                    : `<div class="cleo-card-fallback"></div>`
                }
                <div class="cleo-card-scrim" aria-hidden="true"></div>
                <span class="cleo-card-tag">${esc(item.en || item.meta || item.title)}</span>
                <div class="cleo-card-overlay">
                  <div class="cleo-card-text">
                    <h2 class="cleo-card-title">${esc(item.title)}</h2>
                    <p class="cleo-card-sub">${esc(item.subtitle)}</p>
                  </div>
                  <span class="cleo-card-arrow" aria-hidden="true">${ledArrowSvg("right")}</span>
                </div>
              </div>
            </a>
          `
            )
            .join("")}
        </div>
      `;
    } else if (tab === "news") {
      const events = (DATA.training && DATA.training.items) || [];
      bodyHtml = `
        <div class="cleo-card-grid">
          ${events
            .map(
              (ev) => `
            <article class="cleo-card cleo-card-clickable" ${ev.poster ? `data-open-poster="${esc(ev.poster)}" data-poster-title="${esc(ev.title)}"` : `data-go-route="training"`} role="button" tabindex="0">
              <div class="cleo-card-media">
                ${
                  ev.poster
                    ? `<img src="${esc(ev.poster)}" alt="${esc(ev.title)}" loading="lazy" />`
                    : `<div class="cleo-card-fallback"></div>`
                }
                <div class="cleo-card-scrim" aria-hidden="true"></div>
                <span class="cleo-card-tag">${esc(ev.category)} · ${esc(ev.date.split(" ")[0])}</span>
                <div class="cleo-card-overlay">
                  <div class="cleo-card-text">
                    <h2 class="cleo-card-title">${esc(ev.title)}</h2>
                    <p class="cleo-card-sub">${esc(ev.location)}</p>
                  </div>
                  <span class="cleo-card-arrow" aria-hidden="true">${ledArrowSvg("right")}</span>
                </div>
              </div>
            </article>
          `
            )
            .join("")}
        </div>
      `;
    } else {
      const works = ((DATA.exhibitions && DATA.exhibitions.items) || []).filter((w) => w.featured || w.cover);
      bodyHtml = `
        <div class="cleo-card-grid">
          ${works
            .map(
              (w) => `
            <article class="cleo-card cleo-card-clickable" data-open-exhibition="${esc(w.id)}" role="button" tabindex="0">
              <div class="cleo-card-media">
                ${
                  w.cover
                    ? `<img src="${esc(w.cover)}" alt="${esc(w.title)}" loading="lazy" />`
                    : `<div class="cleo-card-fallback cleo-card-fallback-typo"><span>${esc(w.workType || w.category)}</span></div>`
                }
                <div class="cleo-card-scrim" aria-hidden="true"></div>
                <span class="cleo-card-tag">${esc(w.category)}</span>
                <div class="cleo-card-overlay">
                  <div class="cleo-card-text">
                    <h2 class="cleo-card-title">${esc(w.title)}</h2>
                    <p class="cleo-card-sub">${esc(w.workType || w.experienceStatus || w.date)}</p>
                  </div>
                  <span class="cleo-card-arrow" aria-hidden="true">${ledArrowSvg("right")}</span>
                </div>
              </div>
            </article>
          `
            )
            .join("")}
        </div>
        <div class="cleo-sheet-foot-cta">
          <a class="cleo-glass-cta" href="#/exhibitions">进入 3D 沉浸展览 ↗</a>
        </div>
      `;
    }

    return `
      <div class="cleo-page-stage cleo-home-stage">
        <section class="hero-stage" id="homeHeroStage" aria-label="实验室主视觉">
          <div class="hero-ambient-orbs" aria-hidden="true">
            <span class="hero-orb hero-orb-1"></span>
            <span class="hero-orb hero-orb-2"></span>
          </div>

          <div class="hero-ribbon-float" id="heroRibbonFloat">
            <div class="hero-ribbon-stage" id="heroRibbonStage">
              <img
                id="heroRibbonImg"
                class="hero-ribbon-img"
                src="assets/images/hero-ribbon-clean.png?v=20261210-liquid"
                alt="液态丝绸与古籍碑拓地图织带"
                draggable="false"
              />
            </div>
          </div>

          <div class="hero-typo">
            <div class="hero-word-line hero-word-top" aria-label="ZJU">
              ${renderInteractiveLetters("ZJU")}
            </div>
            <div class="hero-word-line hero-word-bottom" aria-label="HistDI Lab">
              ${renderInteractiveLetters("HistDI Lab")}
            </div>
            <p class="hero-cn-title">${esc(DATA.lab.name)}</p>
            <p class="hero-en-sub">${esc(DATA.lab.englishName)}</p>
            <div class="hero-actions">
              <button class="cleo-glass-cta hero-cta-primary" type="button" data-scroll-to="homeExploreSheet">
                <span>浏览实验室板块</span>
                <span aria-hidden="true">↓</span>
              </button>
              <a class="cleo-glass-cta" href="#/exhibitions">
                <span>进入 3D 沉浸展览</span>
                <span aria-hidden="true">↗</span>
              </a>
            </div>
          </div>
        </section>

        <section class="cleo-sheet cleo-home-sheet liquid-glass-sheet" id="homeExploreSheet">
          <div class="cleo-tabs-sticky">
            <div class="cleo-tabs-capsule" role="tablist" aria-label="首页视图切换">
              <button class="cleo-tab-btn ${tab === "overview" ? "is-active" : ""}" type="button" data-home-tab="overview">板块总览</button>
              <button class="cleo-tab-btn ${tab === "news" ? "is-active" : ""}" type="button" data-home-tab="news">最新动态</button>
              <button class="cleo-tab-btn ${tab === "works" ? "is-active" : ""}" type="button" data-home-tab="works">精选作品</button>
            </div>
          </div>

          ${bodyHtml}
        </section>
      </div>
    `;
  }

  function initHomeButterflies() {
    const portal = document.getElementById("homePortal");
    const canvas = document.getElementById("portalButterflyCanvas");
    if (!portal || !canvas) return () => {};

    const ctx = canvas.getContext("2d");
    if (!ctx) return () => {};

    // 五款高清半透明桃花瓣蝴蝶素材（纯淡粉、淡粉青绿尖、浅樱青岚、青岚薄翼、深樱叠瓣）
    const BUTTERFLY_ASSETS = [
      {
        src: "assets/images/butterfly-petal-pink.png",
        dust: "rgba(232, 168, 184, 0.40)"
      },
      {
        src: "assets/images/butterfly-petal-jade.png",
        dust: "rgba(164, 192, 174, 0.38)"
      },
      {
        src: "assets/images/butterfly-petal-mist.png",
        dust: "rgba(218, 178, 182, 0.36)"
      },
      {
        src: "assets/images/butterfly-petal-celadon.png",
        dust: "rgba(154, 198, 178, 0.38)"
      },
      {
        src: "assets/images/butterfly-petal-blossom.png",
        dust: "rgba(238, 158, 178, 0.40)"
      }
    ];

    const loadedSprites = BUTTERFLY_ASSETS.map((item) => {
      const img = new Image();
      img.src = item.src;
      return { img, dust: item.dust };
    });

    let butterflies = [];
    let motes = [];
    let rafId = null;
    let lastTime = 0;
    let downX = 0;
    let downY = 0;
    let pointerValid = false;
    let vw = 1280;
    let vh = 800;

    function resize() {
      vw = portal.clientWidth || window.innerWidth;
      vh = portal.clientHeight || window.innerHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(vw * dpr));
      canvas.height = Math.max(1, Math.floor(vh * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function spawnButterfly(x, y) {
      if (butterflies.length >= 12) {
        butterflies.shift();
      }
      const ready = loadedSprites.filter((s) => s.img.complete && s.img.naturalWidth > 0);
      const chosen = ready.length > 0
        ? ready[Math.floor(Math.random() * ready.length)]
        : loadedSprites[Math.floor(Math.random() * loadedSprites.length)];

      const baseAngle = -Math.PI / 2 + (Math.random() - 0.5) * 1.45;
      const speed = 32 + Math.random() * 24;

      butterflies.push({
        x,
        y,
        vx: Math.cos(baseAngle) * speed,
        vy: Math.sin(baseAngle) * speed,
        angle: baseAngle,
        speed,
        drawSize: 50 + Math.random() * 24, // 精致轻盈尺寸（约 50~74px）
        tiltBias: (Math.random() - 0.5) * 0.34, // 轻微 3/4 侧身立体感
        age: 0,
        maxAge: 8.2 + Math.random() * 3.8,
        flapPhase: Math.random() * Math.PI * 2,
        flapSpeed: 7.2 + Math.random() * 2.4,
        glideTimer: 0,
        turnSeed: Math.random() * 100,
        palette: { dust: chosen.dust },
        img: chosen.img,
        moteCooldown: 0
      });

      // 起飞瞬间散落几粒极淡花瓣柔光微尘
      for (let i = 0; i < 5; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = 5 + Math.random() * 12;
        motes.push({
          x,
          y,
          vx: Math.cos(a) * sp,
          vy: Math.sin(a) * sp - 4,
          r: 0.9 + Math.random() * 1.2,
          age: 0,
          maxAge: 0.75 + Math.random() * 0.6,
          color: chosen.dust
        });
      }

      if (rafId === null) {
        lastTime = performance.now();
        rafId = window.requestAnimationFrame(tick);
      }
    }

    function drawButterfly(b) {
      if (!b.img || !b.img.complete || b.img.naturalWidth === 0) return;

      const fadeIn = Math.min(1, b.age / 0.5);
      const fadeOut = Math.min(1, (b.maxAge - b.age) / 1.5);
      const edgeMargin = 54;
      const edgeDist = Math.min(b.x + 28, vw - b.x + 28, b.y + 28, vh - b.y + 28);
      const edgeFade = Math.max(0, Math.min(1, edgeDist / edgeMargin));
      const alpha = Math.max(0, fadeIn * fadeOut * edgeFade * 0.62);
      if (alpha <= 0.01) return;

      const unfold = 0.58 + 0.42 * (1 - Math.pow(1 - fadeIn, 3));
      const size = b.drawSize * unfold;
      const halfDraw = size / 2;
      const flap = Math.abs(Math.cos(b.flapPhase));
      const rightScaleX = Math.max(0.2, Math.min(1.06, (0.24 + 0.76 * flap) * (1 + b.tiltBias)));
      const leftScaleX = Math.max(0.2, Math.min(1.06, (0.24 + 0.76 * flap) * (1 - b.tiltBias)));

      const sw = b.img.naturalWidth;
      const sh = b.img.naturalHeight;
      const halfSrc = sw / 2;

      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(b.angle + Math.PI / 2);
      ctx.globalAlpha = alpha;

      // 还原参考图中柔和的日光纸面投影（随振翅高低轻微呼吸变化）
      const lift = 1 - flap * 0.35;
      ctx.shadowColor = "rgba(88, 76, 74, 0.15)";
      ctx.shadowBlur = 6 + lift * 5;
      ctx.shadowOffsetX = 4 + lift * 4;
      ctx.shadowOffsetY = 6 + lift * 5;

      // 左翼（沿中轴动态透视缩放）
      ctx.save();
      ctx.scale(leftScaleX, 1);
      ctx.drawImage(b.img, 0, 0, halfSrc, sh, -halfDraw, -halfDraw, halfDraw, size);
      ctx.restore();

      // 右翼（沿中轴动态透视缩放）
      ctx.save();
      ctx.scale(rightScaleX, 1);
      ctx.drawImage(b.img, halfSrc, 0, halfSrc, sh, 0, -halfDraw, halfDraw, size);
      ctx.restore();

      ctx.restore();
    }

    function tick(now) {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      ctx.clearRect(0, 0, vw, vh);

      // 更新并绘制微尘尾迹
      for (let i = motes.length - 1; i >= 0; i--) {
        const m = motes[i];
        m.age += dt;
        if (m.age >= m.maxAge) {
          motes.splice(i, 1);
          continue;
        }
        m.x += m.vx * dt;
        m.y += m.vy * dt;
        m.vx *= 0.96;
        m.vy *= 0.96;
        const a = 1 - m.age / m.maxAge;
        ctx.save();
        ctx.globalAlpha = a * 0.7;
        ctx.fillStyle = m.color;
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.r * (0.6 + 0.4 * a), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 更新并绘制每只蝴蝶
      for (let i = butterflies.length - 1; i >= 0; i--) {
        const b = butterflies[i];
        b.age += dt;

        // 偶尔短暂滑翔，节奏更像真实蝴蝶
        if (b.glideTimer > 0) {
          b.glideTimer -= dt;
          b.flapPhase += dt * 1.4;
        } else {
          b.flapPhase += dt * b.flapSpeed;
          if (Math.random() < dt * 0.35 && Math.abs(Math.cos(b.flapPhase)) > 0.78) {
            b.glideTimer = 0.22 + Math.random() * 0.3;
          }
        }

        // 平滑蜿蜒转向 + 轻微向上飘移
        const wander =
          Math.sin(b.age * 1.35 + b.turnSeed) * 0.65 +
          Math.cos(b.age * 0.72 + b.turnSeed * 1.7) * 0.45;
        b.angle += wander * dt * 0.9;

        // 随每次振翅产生细微上下起伏
        const flapLift = Math.sin(b.flapPhase * 2) * 14;
        const curSpeed = b.speed * (0.78 + 0.32 * Math.sin(b.age * 1.1 + b.turnSeed));
        b.vx = Math.cos(b.angle) * curSpeed;
        b.vy = Math.sin(b.angle) * curSpeed - 8 + flapLift * 0.25;

        b.x += b.vx * dt;
        b.y += b.vy * dt;

        // 偶尔落下一点极淡尾迹微尘
        b.moteCooldown -= dt;
        if (b.moteCooldown <= 0 && b.age > 0.25) {
          b.moteCooldown = 0.22 + Math.random() * 0.18;
          motes.push({
            x: b.x + (Math.random() - 0.5) * 6,
            y: b.y + (Math.random() - 0.5) * 6,
            vx: (Math.random() - 0.5) * 8,
            vy: 4 + Math.random() * 8,
            r: 0.9 + Math.random() * 1.0,
            age: 0,
            maxAge: 0.8 + Math.random() * 0.5,
            color: b.palette.dust
          });
        }

        const outOfBounds = b.x < -80 || b.x > vw + 80 || b.y < -80 || b.y > vh + 80;
        if (b.age >= b.maxAge || outOfBounds) {
          butterflies.splice(i, 1);
          continue;
        }

        drawButterfly(b);
      }

      if (butterflies.length > 0 || motes.length > 0) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        rafId = null;
        ctx.clearRect(0, 0, vw, vh);
      }
    }

    function isBlankTarget(target) {
      if (!target || typeof target.closest !== "function") return false;
      return !target.closest(".wheel-card, .portal-rail, a, button");
    }

    function onPointerDown(e) {
      if (e.button !== 0) return;
      if (detailModal.classList.contains("open")) return;
      if (!isBlankTarget(e.target)) {
        pointerValid = false;
        return;
      }
      pointerValid = true;
      downX = e.clientX;
      downY = e.clientY;
    }

    function onPointerUp(e) {
      if (!pointerValid) return;
      pointerValid = false;
      if (detailModal.classList.contains("open")) return;
      const dist = Math.hypot(e.clientX - downX, e.clientY - downY);
      if (dist < 6 && isBlankTarget(e.target)) {
        spawnButterfly(e.clientX, e.clientY);
      }
    }

    resize();
    window.addEventListener("resize", resize);
    portal.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointerup", onPointerUp);

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      portal.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointerup", onPointerUp);
    };
  }

  function initHomeWheel() {
    const portal = document.getElementById("homePortal");
    const stage = document.getElementById("portalStage");
    if (!portal || !stage) return;

    const cards = Array.from(stage.querySelectorAll("[data-wheel-card]"));
    const navLinks = Array.from(portal.querySelectorAll("[data-wheel-index]"));
    const count = cards.length;
    if (count === 0) return;

    let currentPos = 0;
    let targetPos = 0;
    let rafId = null;
    let isHovering = false;
    let isDragging = false;
    let dragStartY = 0;
    let dragLastY = 0;
    let dragDistance = 0;
    let dragVelocity = 0;
    let idlePauseUntil = 0;
    let activeIdx = -1;

    function wrapDelta(index, pos) {
      let d = (((index - pos) % count) + count) % count;
      if (d > count / 2) d -= count;
      return d;
    }

    function snapToNearestIndex(targetIdx) {
      const d = wrapDelta(targetIdx, targetPos);
      targetPos += d;
    }

    function updateCards() {
      const vh = window.innerHeight || 800;
      const vw = window.innerWidth || 1200;
      const isCompact = vw <= 860;
      const radius = isCompact
        ? Math.min(Math.max(vh * 0.28, 195), 245)
        : Math.min(Math.max(vh * 0.42, 300), 390);
      const effectiveSlots = Math.min(Math.max(count, 5), 7);
      const chord = 2 * radius * Math.sin(Math.PI / effectiveSlots);
      const rawH = Math.round(chord * 0.72);
      const maxCardW = isCompact ? Math.round(vw * 0.82) : Math.round(vw * 0.42);
      const cardW = Math.max(Math.min(Math.round(rawH * (16 / 9)), maxCardW), isCompact ? 280 : 420);
      const frameH = Math.round(cardW * (9 / 16));

      let nearestIdx = 0;
      let nearestAbs = Infinity;

      for (let i = 0; i < count; i++) {
        const d = wrapDelta(i, currentPos);
        const absD = Math.abs(d);
        if (absD < nearestAbs) {
          nearestAbs = absD;
          nearestIdx = i;
        }

        // 按固定角度步进排布 3D 纵向卡片柱（仅展示前后可见弧段，避免多卡片背面穿插重叠）
        const stepDeg = count <= 7 ? 360 / Math.max(count, 4) : 34;
        const deg = -(d * stepDeg);
        const theta = (d * stepDeg * Math.PI) / 180;
        const depth = Math.cos(theta);
        const isVisibleArc = absD <= 2.75 && depth > -0.15;
        const isFront = depth >= 0.25 && absD <= 2.2;

        const card = cards[i];
        const frame = card.querySelector(".wheel-card-frame");
        const meta = card.querySelector(".wheel-card-meta");

        if (frame) {
          frame.style.height = `${frameH}px`;
        }
        card.style.width = `${cardW}px`;
        card.dataset.depth = depth.toFixed(2);

        card.style.transform = `translate3d(-50%, -50%, 0) rotateX(${deg.toFixed(2)}deg) translateZ(${radius.toFixed(1)}px)`;
        const cardOpacity = isVisibleArc ? Math.max(0, Math.min(1, Math.pow(Math.max(0, depth), 1.05))) : 0;
        card.style.opacity = cardOpacity.toFixed(3);
        card.style.visibility = isVisibleArc ? "visible" : "hidden";
        card.style.zIndex = String(Math.round(500 + depth * 200));
        card.style.pointerEvents = isFront ? "auto" : "none";
        card.classList.toggle("is-active", absD < 0.42);
        card.classList.toggle("is-back", depth < 0);

        if (meta) {
          meta.style.opacity = (isVisibleArc ? 0.25 + 0.75 * Math.max(0, depth) : 0).toFixed(3);
        }
      }

      if (nearestIdx !== activeIdx) {
        activeIdx = nearestIdx;
        navLinks.forEach((link, idx) => {
          link.classList.toggle("is-current", idx === activeIdx);
        });
        const counterEl = document.getElementById("exhWheelCounter");
        if (counterEl) {
          counterEl.textContent = `${String(activeIdx + 1).padStart(2, "0")} / ${String(count).padStart(2, "0")}`;
        }
      }
    }

    function tick(now) {
      if (!isDragging && !isHovering && now > idlePauseUntil) {
        targetPos += 0.0022;
      }
      if (!isDragging && Math.abs(dragVelocity) > 0.0005) {
        targetPos += dragVelocity;
        dragVelocity *= 0.92;
      }
      currentPos += (targetPos - currentPos) * 0.1;
      updateCards();
      rafId = window.requestAnimationFrame(tick);
    }

    function onWheel(e) {
      if (detailModal.classList.contains("open")) return;
      e.preventDefault();
      targetPos += e.deltaY * 0.0042;
      idlePauseUntil = performance.now() + 2800;
    }

    function onPointerDown(e) {
      if (e.button !== 0) return;
      isDragging = true;
      dragStartY = e.clientY;
      dragLastY = e.clientY;
      dragDistance = 0;
      dragVelocity = 0;
      idlePauseUntil = performance.now() + 3000;
      stage.classList.add("is-dragging");
    }

    function onPointerMove(e) {
      if (!isDragging) return;
      const dy = e.clientY - dragLastY;
      dragLastY = e.clientY;
      dragDistance += Math.abs(dy);
      const delta = -dy * 0.0056;
      targetPos += delta;
      dragVelocity = delta * 0.65;
    }

    function onPointerUp() {
      if (!isDragging) return;
      isDragging = false;
      stage.classList.remove("is-dragging");
      idlePauseUntil = performance.now() + 2600;
    }

    function onKeyDown(e) {
      if (detailModal.classList.contains("open")) return;
      if (e.key === "ArrowDown") {
        e.preventDefault();
        targetPos = Math.round(targetPos) + 1;
        idlePauseUntil = performance.now() + 3000;
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        targetPos = Math.round(targetPos) - 1;
        idlePauseUntil = performance.now() + 3000;
      }
    }

    function onCardClick(e) {
      if (dragDistance > 6) {
        e.preventDefault();
        return;
      }
      const card = e.currentTarget;
      const exhId = card.dataset.exhId;
      if (exhId) {
        openExhibitionModal(exhId);
        return;
      }
      const route = card.dataset.route;
      if (route) {
        window.location.hash = `#/${route}`;
      }
    }

    function onCardKeyDown(e) {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        const exhId = e.currentTarget.dataset.exhId;
        if (exhId) {
          openExhibitionModal(exhId);
          return;
        }
        const route = e.currentTarget.dataset.route;
        if (route) window.location.hash = `#/${route}`;
      }
    }

    function onNavEnter(e) {
      isHovering = true;
      const idx = Number(e.currentTarget.dataset.wheelIndex);
      if (!Number.isNaN(idx)) {
        snapToNearestIndex(idx);
      }
    }

    function onNavLeave() {
      isHovering = false;
      idlePauseUntil = performance.now() + 2000;
    }

    function onStageEnter() {
      isHovering = true;
    }

    function onStageLeave() {
      isHovering = false;
      idlePauseUntil = performance.now() + 1800;
    }

    window.addEventListener("wheel", onWheel, { passive: false });
    stage.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
    window.addEventListener("keydown", onKeyDown);
    stage.addEventListener("mouseenter", onStageEnter);
    stage.addEventListener("mouseleave", onStageLeave);

    cards.forEach((card) => {
      card.addEventListener("click", onCardClick);
      card.addEventListener("keydown", onCardKeyDown);
    });

    navLinks.forEach((link) => {
      link.addEventListener("mouseenter", onNavEnter);
      link.addEventListener("mouseleave", onNavLeave);
    });

    const cleanupButterflies = initHomeButterflies();

    updateCards();

    // 彩墨卡片 → 流动粒子（悬停时粒子凝聚为图标）
    const inkHandles = [];
    if (window.InkParticles) {
      cards.forEach((card) => {
        const src = card.dataset.inkSrc;
        const frame = card.querySelector(".wheel-card-frame");
        if (src && frame) {
          inkHandles.push(window.InkParticles.attach(frame, src, { card, iconSrc: card.dataset.inkIcon || "" }));
        }
      });
    }

    // 图片卡片 → 悬停丝绸褶皱动效
    const silkHandles = [];
    if (window.SilkRipple) {
      cards.forEach((card) => {
        if (card.dataset.inkSrc) return;
        const frame = card.querySelector(".wheel-card-frame");
        const img = frame ? frame.querySelector("img.wheel-media") : null;
        if (frame && img) {
          silkHandles.push(window.SilkRipple.attach(frame, img));
        }
      });
    }
    rafId = window.requestAnimationFrame(tick);

    cleanupHomeWheel = () => {
      if (cleanupButterflies) cleanupButterflies();
      inkHandles.forEach((h) => h.destroy());
      silkHandles.forEach((h) => h.destroy());
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      window.removeEventListener("wheel", onWheel);
      stage.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
      window.removeEventListener("keydown", onKeyDown);
      stage.removeEventListener("mouseenter", onStageEnter);
      stage.removeEventListener("mouseleave", onStageLeave);
      cards.forEach((card) => {
        card.removeEventListener("click", onCardClick);
        card.removeEventListener("keydown", onCardKeyDown);
      });
      navLinks.forEach((link) => {
        link.removeEventListener("mouseenter", onNavEnter);
        link.removeEventListener("mouseleave", onNavLeave);
      });
      cleanupHomeWheel = null;
    };
  }

  function openWechatModal() {
    const qrHtml = DATA.lab.wechat.qrImage
      ? `<img src="${esc(DATA.lab.wechat.qrImage)}" alt="微信公众号二维码" style="width:156px;height:156px;object-fit:cover;border-radius:6px;margin:0 auto 12px;border:1px solid var(--border-hairline);" />`
      : `<div style="width:156px;height:156px;margin:0 auto 12px;border:1px dashed var(--border-strong);border-radius:6px;display:grid;place-items:center;color:var(--ink-muted);font-size:0.84rem;background:var(--bg-paper);">公众号二维码占位</div>`;
    const siteQr = DATA.lab.siteQr || {
      title: "实验室官方网站",
      description: "扫码直接访问官网，便于讲座 PPT 与宣传海报展示。",
      qrImage: "assets/images/site-qr.png"
    };
    const siteQrHtml = siteQr.qrImage
      ? `<img src="${esc(siteQr.qrImage)}" alt="实验室官方网站二维码" style="width:156px;height:156px;object-fit:cover;border-radius:6px;margin:0 auto 12px;border:1px solid var(--border-hairline);" />`
      : `<div style="width:156px;height:156px;margin:0 auto 12px;border:1px dashed var(--border-strong);border-radius:6px;display:grid;place-items:center;color:var(--ink-muted);font-size:0.84rem;background:var(--bg-paper);">官网二维码占位</div>`;

    modalTitle.textContent = "微信公众号与官网二维码";
    modalBody.innerHTML = `
      <div class="modal-qr-grid">
        <div class="modal-qr-item">
          ${qrHtml}
          <div class="modal-qr-title">${esc(DATA.lab.wechat.accountName)}</div>
          <p class="modal-qr-desc">${esc(DATA.lab.wechat.description)}</p>
        </div>
        <div class="modal-qr-item">
          ${siteQrHtml}
          <div class="modal-qr-title">${esc(siteQr.title)}</div>
          <p class="modal-qr-desc">${esc(siteQr.description)}</p>
        </div>
      </div>
    `;
    detailModal.classList.add("open");
    detailModal.setAttribute("aria-hidden", "false");
  }

  // --------------------------------------------------------------------------
  // 页面 2：团队介绍页 (Team) —— AffectUI 左侧分类导轨 + 右侧模块化网格/分组列表
  // --------------------------------------------------------------------------
  function renderTeam() {
    const tab = state.teamTab;
    const totalCount =
      DATA.team.research.length + DATA.team.partners.length + DATA.team.students.length;
    let listHtml = "";

    if (tab === "research") {
      listHtml = `
        <div class="card-grid-2">
          ${DATA.team.research
            .map(
              (m) => `
            <article class="card team-card">
              <div class="team-card-head">
                <div class="avatar">
                  ${m.image ? `<img src="${esc(m.image)}" alt="${esc(m.name)}" decoding="async" />` : esc(m.name.slice(0, 1))}
                </div>
                <div>
                  <h3 class="team-name">${esc(m.name)}</h3>
                  <div class="team-role">${esc(m.role)}${m.affiliation ? ` · ${esc(m.affiliation)}` : ""}</div>
                </div>
              </div>
              ${m.focus ? `<div class="team-focus-box"><strong>${esc(m.focusLabel || "研究方向")}：</strong>${esc(m.focus)}</div>` : ""}
              ${m.bio ? `<p class="team-bio">${esc(m.bio)}</p>` : ""}
              <div class="card-footer">
                <span class="team-email">${m.email ? esc(m.email) : ""}</span>
                ${
                  m.link
                    ? `<a class="btn btn-outline btn-sm" href="${esc(m.link)}" target="_blank" rel="noopener">个人主页 ↗</a>`
                    : `<span class="tag">${esc(m.tag || "核心成员")}</span>`
                }
              </div>
            </article>
          `
            )
            .join("")}
        </div>
      `;
    } else if (tab === "partners") {
      listHtml = `
        <div class="card-grid-2">
          ${DATA.team.partners
            .map(
              (p) => `
            <article class="card">
              <div class="aui-card-stage-wrap">
                <div class="aui-card-stage">
                  <div class="partner-logo-stage">
                    ${p.logo ? `<img src="${esc(p.logo)}" alt="${esc(p.name)}" style="max-height:42px;" />` : esc(p.name)}
                  </div>
                  <div class="stage-badges">
                    <span class="stage-pill">${esc(p.category)}</span>
                  </div>
                </div>
              </div>
              <div class="card-body">
                <h3 class="card-title">${esc(p.name)}</h3>
                <div class="team-focus-box" style="margin-bottom:10px;"><strong>合作方向：</strong>${esc(p.cooperation)}</div>
                ${p.description ? `<p class="card-desc">${esc(p.description)}</p>` : ""}
                <div class="card-footer">
                  <span style="font-size:0.78rem;color:var(--ink-muted);">产学研合作机构</span>
                  ${
                    p.website
                      ? `<a class="btn btn-outline btn-sm" href="${esc(p.website)}" target="_blank" rel="noopener">访问官网 ↗</a>`
                      : ""
                  }
                </div>
              </div>
            </article>
          `
            )
            .join("")}
        </div>
      `;
    } else {
      const studentsIntroHtml = DATA.team.studentsIntro
        ? `
          <div class="card" style="padding:24px;margin-bottom:16px;">
            <h3 class="card-title" style="margin-bottom:10px;">学生实践与研究团队</h3>
            <p class="card-desc" style="margin:0;line-height:1.8;">${esc(DATA.team.studentsIntro)}</p>
          </div>
        `
        : "";

      listHtml =
        DATA.team.students.length > 0
          ? `
        ${studentsIntroHtml}
        <div class="aui-list-group">
          <div class="aui-list-header">
            <span>学生研究成员</span>
            <span>共 ${DATA.team.students.length} 位</span>
          </div>
          ${DATA.team.students
            .map(
              (s) => `
            <article class="aui-list-row student-row">
              <div class="avatar avatar-sm">
                ${s.image ? `<img src="${esc(s.image)}" alt="${esc(s.name)}" />` : esc(s.name.slice(0, 1))}
              </div>
              <div>
                <h3 class="team-name" style="font-size:0.96rem;">${esc(s.name)}</h3>
                <div class="student-meta">${esc(s.major)} · <strong>参与方向：</strong>${esc(s.project)}</div>
              </div>
              <div>
                <span class="badge badge-beta">${esc(s.degree)}</span>
              </div>
            </article>
          `
            )
            .join("")}
        </div>
      `
          : studentsIntroHtml || `<div class="empty-state">学生团队信息核定中。</div>`;
    }

    return `
      ${renderPageHeader("People & Partners", "团队介绍", DATA.team.intro, totalCount > 0 ? `${totalCount} 项公开展示` : "")}

      <div class="container">
        <div class="aui-split-layout">
          <aside class="aui-rail" role="tablist" aria-label="团队分类">
            <div class="aui-rail-label">分类浏览</div>
            <button class="aui-rail-item ${tab === "research" ? "active" : ""}" data-team-tab="research" type="button">
              <span>研究团队</span>
              <span class="aui-rail-count">${DATA.team.research.length}</span>
            </button>
            <button class="aui-rail-item ${tab === "partners" ? "active" : ""}" data-team-tab="partners" type="button">
              <span>产业伙伴</span>
              <span class="aui-rail-count">${DATA.team.partners.length}</span>
            </button>
            <button class="aui-rail-item ${tab === "students" ? "active" : ""}" data-team-tab="students" type="button">
              <span>学生团队</span>
              ${DATA.team.students.length > 0 ? `<span class="aui-rail-count">${DATA.team.students.length}</span>` : ""}
            </button>
          </aside>

          <div>
            ${listHtml}
          </div>
        </div>
      </div>
    `;
  }

  // --------------------------------------------------------------------------
  // 页面 3：沉浸展览 (Exhibitions) —— 左侧四分栏导轨 + 右侧互动作品卡片网格
  // --------------------------------------------------------------------------
  function renderExhibitionCard(item) {
    const hasPlayableVideo = Boolean(item.videoUrl && /\.(mp4|webm|mov)(\?|$)/i.test(item.videoUrl));
    const isVideo = item.mediaType === "video" || hasPlayableVideo;
    let coverHtml = "";
    if (hasPlayableVideo) {
      coverHtml = `<video class="media-video" controls playsinline preload="metadata"${item.cover ? ` poster="${esc(item.cover)}"` : ""} src="${esc(item.videoUrl)}"></video>`;
    } else if (item.cover) {
      coverHtml = `<img src="${esc(item.cover)}" alt="${esc(item.title)}" />`;
    } else {
      coverHtml = `
        <div class="media-placeholder">
          <div class="media-placeholder-type">${isVideo ? "VIDEO PREVIEW" : esc(item.workType || "INTERACTIVE WORK")}</div>
          <div class="media-placeholder-hint">${esc(item.title)}</div>
        </div>
      `;
    }

    return `
      <article class="card">
        <div class="aui-card-stage-wrap">
          <div class="aui-card-stage media-cover">
            ${coverHtml}
            <div class="stage-badges">
              <span class="stage-pill">${esc(item.category)}</span>
              ${item.featured ? `<span class="stage-pill play-pill">精选作品</span>` : ""}
              ${isVideo ? `<span class="stage-pill play-pill">▶ 先导片</span>` : ""}
            </div>
          </div>
        </div>
        <div class="card-body">
          <div class="card-meta">
            <span>${esc(item.date)}</span>
            <span>${esc(item.location)}</span>
          </div>
          <h3 class="card-title">${esc(item.title)}</h3>
          ${
            item.authors
              ? `<div style="font-size:0.82rem;color:var(--ink-secondary);margin-bottom:8px;"><strong>作者：</strong>${esc(item.authors)}${item.advisors ? ` · <strong>指导：</strong>${esc(item.advisors)}` : ""}</div>`
              : ""
          }
          <p class="card-desc">${esc(item.summary)}</p>
          <div class="card-tags">
            ${(item.tags || []).map((t) => `<span class="tag">${esc(t)}</span>`).join("")}
          </div>
          <div class="card-footer">
            <span style="font-size:0.78rem;color:var(--ink-muted);">${esc(item.experienceStatus || (isVideo ? "先导片预览" : "图文详情"))}</span>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              ${
                item.externalLink
                  ? `<a class="btn btn-primary btn-sm" href="${esc(item.externalLink)}" target="_blank" rel="noopener">体验入口 ↗</a>`
                  : ""
              }
              <button class="btn btn-outline btn-sm" data-open-exhibition="${esc(item.id)}" type="button">
                ${hasPlayableVideo ? "大图播放 / 详情" : "查看详情"}
              </button>
            </div>
          </div>
        </div>
      </article>
    `;
  }

  function renderExhibitions() {
    const cats =
      Array.isArray(DATA.exhibitions.categories) && DATA.exhibitions.categories.length > 0
        ? DATA.exhibitions.categories
        : ["全部", "学生课程作品", "影视/互动影游", "文创IP", "数字展览"];
    const items =
      state.exhibitionCat === "全部"
        ? DATA.exhibitions.items
        : DATA.exhibitions.items.filter((i) => i.category === state.exhibitionCat);

    if (state.exhibitionView === "wheel") {
      return `
        <section class="home-portal exh-wheel-portal" id="homePortal">
          <aside class="portal-rail exh-wheel-rail" aria-label="沉浸展览分类">
            <div class="exh-wheel-head">
              <div class="exh-wheel-eyebrow">IMMERSIVE EXHIBITIONS</div>
              <h1 class="exh-wheel-title">沉浸展览</h1>
              <div class="exh-wheel-counter" id="exhWheelCounter">01 / ${String(Math.max(items.length, 1)).padStart(2, "0")}</div>
            </div>

            <div class="exh-wheel-cats" role="tablist" aria-label="展览分栏">
              ${cats
                .map((c) => {
                  const count =
                    c === "全部"
                      ? DATA.exhibitions.items.length
                      : DATA.exhibitions.items.filter((i) => i.category === c).length;
                  return `
                <button class="cleo-pill ${state.exhibitionCat === c ? "is-active" : ""}" data-exh-cat="${esc(c)}" type="button">
                  <span>${esc(c)}</span>
                  <span class="cleo-pill-count">${count}</span>
                </button>
              `;
                })
                .join("")}
            </div>

            <div class="exh-wheel-mode-switch">
              <button class="cleo-glass-cta" type="button" data-exh-view="grid">切换网格浏览</button>
            </div>
          </aside>

          <div class="portal-stage exh-wheel-stage" id="portalStage" aria-label="沉浸展览3D作品轮">
            <div class="portal-wheel" id="portalWheel">
              ${items
                .map((item, idx) => {
                  const hasVideo = Boolean(item.videoUrl && /\.(mp4|webm|mov)(\?|$)/i.test(item.videoUrl));
                  const mediaInner = item.cover
                    ? `<img class="wheel-media" src="${esc(item.cover)}" alt="${esc(item.title)}" draggable="false" />`
                    : `<div class="exh-wheel-typo-cover">
                         <span class="exh-wheel-typo-cat">${esc(item.workType || item.category)}</span>
                         <span class="exh-wheel-typo-sub">${esc(item.location || item.date)}</span>
                       </div>`;
                  return `
                    <article
                      class="wheel-card exh-wheel-card"
                      data-wheel-card="${idx}"
                      data-exh-id="${esc(item.id)}"
                      tabindex="0"
                      role="button"
                      aria-label="查看作品：${esc(item.title)}"
                    >
                      <div class="wheel-card-meta">${String(idx + 1).padStart(2, "0")} · ${esc(item.category)}${hasVideo ? " · ▶ 先导片" : ""}</div>
                      <div class="wheel-card-frame exh-wheel-frame">
                        ${mediaInner}
                        <div class="cleo-card-scrim" aria-hidden="true"></div>
                        <span class="cleo-card-tag">${esc(item.category)}${hasVideo ? " · ▶" : ""}</span>
                        <div class="cleo-card-overlay">
                          <div class="cleo-card-text">
                            <h2 class="cleo-card-title">${esc(item.title)}</h2>
                            <p class="cleo-card-sub">${esc(item.workType || item.experienceStatus || item.date)}</p>
                          </div>
                          <span class="cleo-card-arrow" aria-hidden="true">${ledArrowSvg("right")}</span>
                        </div>
                      </div>
                    </article>
                  `;
                })
                .join("")}
            </div>
          </div>

          <div class="portal-hint" aria-hidden="true">滚轮或拖拽旋转 · 方向键切换 · 点击作品卡片查看详情与播放视频</div>
        </section>
      `;
    }

    return `
      ${renderPageHeader("Immersive Exhibitions", "沉浸展览", DATA.exhibitions.intro, `${DATA.exhibitions.items.length} 项作品与展陈`)}

      <div class="container">
        <div class="cleo-inline-toolbar">
          <button class="cleo-glass-cta" type="button" data-exh-view="wheel">返回 3D 展轮视图</button>
        </div>
        <div class="aui-split-layout">
          <aside class="aui-rail" role="tablist" aria-label="沉浸展览分类">
            <div class="aui-rail-label">展览分栏</div>
            ${cats
              .map((c) => {
                const count =
                  c === "全部"
                    ? DATA.exhibitions.items.length
                    : DATA.exhibitions.items.filter((i) => i.category === c).length;
                return `
              <button class="aui-rail-item ${state.exhibitionCat === c ? "active" : ""}" data-exh-cat="${esc(c)}" type="button">
                <span>${esc(c)}</span>
                <span class="aui-rail-count">${count}</span>
              </button>
            `;
              })
              .join("")}
          </aside>

          <div>
            ${
              items.length > 0
                ? `<div class="card-grid-2">${items.map(renderExhibitionCard).join("")}</div>`
                : `<div class="empty-state">该分栏内容正在整理中，敬请期待。</div>`
            }
          </div>
        </div>
      </div>
    `;
  }

  // --------------------------------------------------------------------------
  // 页面 4：培训 (Training) —— AffectUI 分组极细线日程容器 + 行内提示条
  // --------------------------------------------------------------------------
  function renderTraining() {
    const cats = ["全部", "会议", "讲座", "学术工作坊"];
    const items =
      state.trainingCat === "全部"
        ? DATA.training.items
        : DATA.training.items.filter((i) => i.category === state.trainingCat);

    return `
      ${renderPageHeader("Events & Courses", "学术活动/课程", DATA.training.intro, `${DATA.training.items.length} 场活动`)}

      <div class="container">
        <div class="filter-bar">
          <div class="filter-tabs">
            ${cats
              .map((c) => {
                const count =
                  c === "全部"
                    ? DATA.training.items.length
                    : DATA.training.items.filter((i) => i.category === c).length;
                return `
              <button class="filter-tab ${state.trainingCat === c ? "active" : ""}" data-train-cat="${esc(c)}" type="button">
                <span>${esc(c)}</span>
                <span class="tab-count">${count}</span>
              </button>
            `;
              })
              .join("")}
          </div>
        </div>

        <div class="aui-list-group">
          <div class="aui-list-header">
            <span>活动日程 · ${esc(state.trainingCat)}</span>
            <span>共 ${items.length} 项</span>
          </div>
          ${items
            .map(
              (ev) => `
            <article class="aui-list-row event-row-aui">
              <div>
                <div class="event-date">${esc(ev.date)}</div>
                <div class="event-meta-sub">${esc(ev.location)}</div>
                ${
                  ev.poster
                    ? `<button type="button" data-open-poster="${esc(ev.poster)}" data-poster-title="${esc(ev.title)}" style="margin-top:10px;padding:0;border:1px solid var(--border-hairline);border-radius:6px;overflow:hidden;background:var(--bg-surface);cursor:pointer;display:block;width:112px;aspect-ratio:3/4;" title="点击查看大图"><img src="${esc(ev.poster)}" alt="${esc(ev.title)} 活动海报" style="width:100%;height:100%;object-fit:cover;display:block;" /></button>`
                    : ""
                }
              </div>
              <div>
                <div class="event-title-row">
                  <h3 class="event-title">${esc(ev.title)}</h3>
                  <span class="badge ${badgeClass(ev.status)}">${esc(ev.category)} · ${esc(ev.status)}</span>
                </div>
                <div class="event-speaker">${esc(ev.speakerOrHost)}</div>
                <p class="event-summary">${esc(ev.summary)}</p>
              </div>
              <div style="display:flex;flex-direction:column;gap:8px;align-items:flex-end;">
                ${
                  ev.poster
                    ? `<button class="btn btn-outline btn-sm" type="button" data-open-poster="${esc(ev.poster)}" data-poster-title="${esc(ev.title)}">查看海报</button>`
                    : ""
                }
                ${
                  ev.link
                    ? `<a class="btn btn-outline btn-sm" href="${esc(ev.link)}" target="_blank" rel="noopener">${esc(ev.linkLabel || "查看详情")} ↗</a>`
                    : `<span style="font-size:0.78rem;color:var(--ink-muted);">${esc(ev.linkLabel || "活动回顾整理中")}</span>`
                }
              </div>
            </article>
          `
            )
            .join("")}
        </div>

        <div class="aui-callout">
          <div class="aui-callout-main">
            <span class="aui-callout-pill">同步通知</span>
            <span>最新讲座、工作坊报名通知将第一时间发布于微信公众号「${esc(DATA.lab.wechat.accountName)}」</span>
          </div>
          <button class="btn btn-outline btn-sm btn-pill" type="button" data-open-wechat="true">
            扫码关注 ▸
          </button>
        </div>
      </div>
    `;
  }

  // --------------------------------------------------------------------------
  // 页面 5：数字平台 / 工具 (Platforms & Tools) —— PPT 左右滑动演示页 + 点击查看详情
  // --------------------------------------------------------------------------
  let cleanupPlatformDeck = null;

  function pad2(n) {
    return String(n).padStart(2, "0");
  }

  function renderPlatformPoster(tool) {
    const initial = (tool.name || "工").slice(0, 1);
    return `
      <div class="platform-icon-placeholder" aria-hidden="true">
        <div class="platform-icon-emblem">${esc(initial)}</div>
      </div>
    `;
  }

  function renderPlatformDetail(tool) {
    const isExtDocs = tool.docsUrl && /^https?:\/\//i.test(tool.docsUrl);
    const slides =
      Array.isArray(tool.slides) && tool.slides.length > 0
        ? tool.slides
        : tool.cover
        ? [{ title: tool.name, image: tool.cover }]
        : [];
    const safeIdx = slides.length > 0 ? Math.max(0, Math.min(state.platformDetailSlideIndex, slides.length - 1)) : 0;
    state.platformDetailSlideIndex = safeIdx;
    const currentSlide = slides[safeIdx] || null;

    return `
      <div class="page-header">
        <div class="container">
          <div class="aui-breadcrumb" aria-label="面包屑导航">
            <a href="#/home">首页</a>
            <span class="aui-breadcrumb-sep">▸</span>
            <a href="javascript:void(0)" data-platform-back="true">数字平台与工具</a>
            <span class="aui-breadcrumb-sep">▸</span>
            <span class="aui-breadcrumb-current">${esc(tool.name)}</span>
          </div>
          <div class="page-title-row">
            <h1 class="page-title">${esc(tool.name)}</h1>
            <span class="badge ${badgeClass(tool.status)}">${esc(tool.status)}</span>
          </div>
          <p class="page-intro">${esc(tool.enName)}${tool.version ? ` · ${esc(tool.version)}` : ""} — ${esc(tool.category)}</p>
        </div>
      </div>

      <div class="container">
        <div class="platform-detail-back">
          <button class="btn btn-outline btn-sm" type="button" data-platform-back="true">
            ← 返回工具展示页
          </button>
          <span class="ppt-kbd-hint">${slides.length > 1 ? "支持 ← → 方向键或左右滑动翻阅简介页 · 按 Esc 返回" : "按 Esc 返回工具展示页"}</span>
        </div>

        ${
          slides.length > 0
            ? `
          <div class="ppt-deck" data-ppt-mode="detail" data-ppt-count="${slides.length}">
            <div class="ppt-stage-shell">
              <div class="ppt-viewport" id="pptViewport">
                <div class="ppt-track" id="pptTrack" style="transform:translateX(-${safeIdx * 100}%);">
                  ${slides
                    .map(
                      (s, i) => `
                    <div class="ppt-slide" style="cursor:default;">
                      <img class="ppt-slide-img" src="${esc(s.image)}" alt="${esc(s.title)}" ${i === safeIdx ? 'fetchpriority="high"' : 'loading="lazy" fetchpriority="low"'} draggable="false" />
                    </div>
                  `
                    )
                    .join("")}
                </div>
              </div>
              ${
                slides.length > 1
                  ? `
                <button class="ppt-arrow ppt-arrow-prev" type="button" data-ppt-dir="-1" aria-label="上一页" ${safeIdx === 0 ? "disabled" : ""}>←</button>
                <button class="ppt-arrow ppt-arrow-next" type="button" data-ppt-dir="1" aria-label="下一页" ${safeIdx === slides.length - 1 ? "disabled" : ""}>→</button>
              `
                  : ""
              }
            </div>

            <div class="ppt-meta-bar">
              <div class="ppt-meta-left">
                <span class="ppt-counter">${pad2(safeIdx + 1)} / ${pad2(slides.length)}</span>
                <span class="ppt-current-title">${esc(currentSlide ? currentSlide.title : tool.name)}</span>
              </div>
              <div class="ppt-meta-right">
                <span class="ppt-current-sub">平台功能与界面简介图</span>
              </div>
            </div>

            ${
              slides.length > 1
                ? `
              <div class="ppt-filmstrip" aria-label="简介幻灯片缩略图">
                ${slides
                  .map(
                    (s, i) => `
                  <button class="ppt-thumb ${i === safeIdx ? "active" : ""}" type="button" data-ppt-goto="${i}">
                    <div class="ppt-thumb-preview">
                      <img src="${esc(s.image)}" alt="${esc(s.title)}" loading="lazy" />
                    </div>
                    <div class="ppt-thumb-label">
                      <span style="overflow:hidden;text-overflow:ellipsis;">${esc(s.title)}</span>
                      <span class="ppt-thumb-num">${pad2(i + 1)}</span>
                    </div>
                  </button>
                `
                  )
                  .join("")}
              </div>
            `
                : ""
            }
          </div>
        `
            : ""
        }

        ${
          tool.embedUrl
            ? `
          <section class="platform-embed-section" aria-label="${esc(tool.embedTitle || tool.name)} 内嵌工作台">
            <div class="platform-embed-header">
              <div class="platform-embed-meta">
                <strong>${esc(tool.embedTitle || tool.name)} · 在线工作台</strong>
                <span>若浏览器拦截第三方 Cookie 导致内嵌登录受限，请点击右侧按钮在新窗口打开</span>
              </div>
              <a class="btn btn-primary btn-sm" href="${esc(tool.demoUrl || tool.embedUrl)}" target="_blank" rel="noopener">
                在新窗口打开 ↗
              </a>
            </div>
            <div class="platform-embed-shell">
              <iframe
                class="platform-embed-frame"
                src="${esc(tool.embedUrl)}"
                title="${esc(tool.embedTitle || tool.enName || tool.name)}"
                allow="fullscreen; clipboard-read; clipboard-write"
                allowfullscreen
                loading="lazy"
              ></iframe>
            </div>
          </section>
        `
            : ""
        }

        <div class="platform-detail-grid">
          <section class="platform-detail-card">
            <h2>平台简介与核心功能</h2>
            <p class="platform-detail-summary">${esc(tool.summary)}</p>
            <ul class="feature-list">
              ${(tool.features || []).map((f) => `<li>${esc(f)}</li>`).join("")}
            </ul>
          </section>

          <aside class="platform-detail-card">
            <h2>基础信息与入口</h2>
            <div class="platform-spec-row">
              <span class="platform-spec-key">所属类别</span>
              <span class="platform-spec-val">${esc(tool.category)}</span>
            </div>
            <div class="platform-spec-row">
              <span class="platform-spec-key">当前状态</span>
              <span class="platform-spec-val"><span class="badge ${badgeClass(tool.status)}">${esc(tool.status)}</span></span>
            </div>
            ${
              tool.version
                ? `
              <div class="platform-spec-row">
                <span class="platform-spec-key">版本</span>
                <span class="platform-spec-val" style="font-family:var(--font-mono);">${esc(tool.version)}</span>
              </div>
            `
                : ""
            }
            <div class="platform-spec-row" style="align-items:flex-start;">
              <span class="platform-spec-key">标签</span>
              <div class="card-tags" style="margin:0;justify-content:flex-end;">
                ${(tool.tags || []).map((t) => `<span class="tag">${esc(t)}</span>`).join("")}
              </div>
            </div>

            <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:18px;">
              ${
                tool.demoUrl
                  ? `<a class="btn btn-primary btn-sm" href="${esc(tool.demoUrl)}" target="_blank" rel="noopener">${esc(tool.demoLabel || "进入平台")} ↗</a>`
                  : `<button class="btn btn-primary btn-sm" type="button" data-toast="正式上线后在 data/site-content.js 填入 demoUrl 即可跳转">${esc(tool.demoLabel || "进入平台（待开放）")}</button>`
              }
              ${
                tool.docsUrl
                  ? `<a class="btn btn-outline btn-sm" href="${esc(tool.docsUrl)}" ${isExtDocs ? 'target="_blank" rel="noopener"' : ""}>${esc(tool.docsLabel || "使用说明")}${isExtDocs ? " ↗" : ""}</a>`
                  : ""
              }
              ${
                tool.repoUrl
                  ? `<a class="btn btn-outline btn-sm" href="${esc(tool.repoUrl)}" target="_blank" rel="noopener">代码仓库 ↗</a>`
                  : ""
              }
            </div>
          </aside>
        </div>
      </div>
    `;
  }

  function renderPlatforms() {
    if (state.platformDetailId) {
      const targetTool = DATA.platforms.items.find((t) => t.id === state.platformDetailId);
      if (targetTool) {
        return renderPlatformDetail(targetTool);
      }
      state.platformDetailId = null;
    }

    const items = DATA.platforms.items || [];

    return `
      <div class="page-header page-header-minimal">
        <div class="container">
          <h1 class="page-title">数字平台与工具</h1>
        </div>
      </div>

      <div class="container">
        <div class="platform-showcase-list">
          ${items
            .map(
              (tool) => `
            <article
              class="platform-showcase-item"
              data-open-platform="${esc(tool.id)}"
              role="button"
              tabindex="0"
              aria-label="查看${esc(tool.name)}详细信息"
            >
              <div class="platform-showcase-icon">
                ${
                  tool.cover
                    ? `<img src="${esc(tool.cover)}" alt="${esc(tool.name)}" draggable="false" />`
                    : renderPlatformPoster(tool)
                }
              </div>
              <h2 class="platform-showcase-name">${esc(tool.name)}</h2>
            </article>
          `
            )
            .join("")}
        </div>
      </div>
    `;
  }

  function stepPlatformSlide(delta) {
    const deck = appRoot.querySelector(".ppt-deck");
    if (!deck) return;
    const mode = deck.dataset.pptMode;
    const count = Number(deck.dataset.pptCount) || 0;
    if (count <= 1) return;

    if (mode === "detail") {
      const next = Math.max(0, Math.min(count - 1, state.platformDetailSlideIndex + delta));
      if (next !== state.platformDetailSlideIndex) {
        state.platformDetailSlideIndex = next;
        renderCurrentPage(false);
      }
    } else {
      const next = Math.max(0, Math.min(count - 1, state.platformSlideIndex + delta));
      if (next !== state.platformSlideIndex) {
        state.platformSlideIndex = next;
        renderCurrentPage(false);
      }
    }
  }

  function initPlatformDeck() {
    const viewport = document.getElementById("pptViewport");
    const track = document.getElementById("pptTrack");
    const deck = appRoot.querySelector(".ppt-deck");
    if (!viewport || !track || !deck) return;

    let dragging = false;
    let startX = 0;
    let deltaX = 0;
    let moved = false;

    function getActiveIndex() {
      return deck.dataset.pptMode === "detail"
        ? state.platformDetailSlideIndex
        : state.platformSlideIndex;
    }

    function onPointerDown(e) {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      dragging = true;
      moved = false;
      startX = e.clientX;
      deltaX = 0;
      viewport.classList.add("is-dragging");
      track.style.transition = "none";
    }

    function onPointerMove(e) {
      if (!dragging) return;
      deltaX = e.clientX - startX;
      if (Math.abs(deltaX) > 6) moved = true;
      const basePct = -getActiveIndex() * 100;
      const offsetPct = (deltaX / Math.max(viewport.clientWidth, 1)) * 100;
      track.style.transform = `translateX(calc(${basePct}% + ${offsetPct.toFixed(2)}%))`;
    }

    function onPointerUp() {
      if (!dragging) return;
      dragging = false;
      viewport.classList.remove("is-dragging");
      track.style.transition = "";
      const threshold = Math.min(90, viewport.clientWidth * 0.14);
      if (deltaX <= -threshold) {
        stepPlatformSlide(1);
      } else if (deltaX >= threshold) {
        stepPlatformSlide(-1);
      } else {
        track.style.transform = `translateX(-${getActiveIndex() * 100}%)`;
      }
      if (moved) {
        viewport.dataset.justDragged = "1";
        setTimeout(() => {
          delete viewport.dataset.justDragged;
        }, 120);
      }
    }

    function onKeyDown(e) {
      if (detailModal.classList.contains("open")) return;
      if (e.target && (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA")) return;
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        stepPlatformSlide(-1);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        stepPlatformSlide(1);
      } else if (e.key === "Escape" && state.platformDetailId) {
        state.platformDetailId = null;
        renderCurrentPage(true);
      }
    }

    viewport.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
    window.addEventListener("keydown", onKeyDown);

    cleanupPlatformDeck = () => {
      viewport.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
      window.removeEventListener("keydown", onKeyDown);
      cleanupPlatformDeck = null;
    };
  }

  // --------------------------------------------------------------------------
  // 页面 6：研究成果 (Research Outputs) —— AffectUI 分组极细线学术列表
  // --------------------------------------------------------------------------
  function renderResearch() {
    const types = ["全部", ...new Set(DATA.research.items.map((r) => r.type))];
    const q = state.researchQuery.trim().toLowerCase();
    const filtered = DATA.research.items.filter((item) => {
      const matchType = state.researchType === "全部" || item.type === state.researchType;
      const matchQuery =
        !q ||
        item.title.toLowerCase().includes(q) ||
        item.authors.toLowerCase().includes(q) ||
        item.venue.toLowerCase().includes(q) ||
        item.abstract.toLowerCase().includes(q);
      return matchType && matchQuery;
    });

    return `
      ${renderPageHeader("Publications & Datasets", "研究成果", DATA.research.intro, `${DATA.research.items.length} 项成果`)}

      <div class="container">
        <div class="filter-bar">
          <div class="filter-tabs">
            ${types
              .map((t) => {
                const count =
                  t === "全部"
                    ? DATA.research.items.length
                    : DATA.research.items.filter((r) => r.type === t).length;
                return `
              <button class="filter-tab ${state.researchType === t ? "active" : ""}" data-research-type="${esc(t)}" type="button">
                <span>${esc(t)}</span>
                <span class="tab-count">${count}</span>
              </button>
            `;
              })
              .join("")}
          </div>
          <input
            type="search"
            class="search-input"
            id="researchSearch"
            placeholder="搜索标题、作者或关键词..."
            value="${esc(state.researchQuery)}"
          />
        </div>

        ${
          filtered.length === 0
            ? `<div class="empty-state">未找到匹配的研究成果，请尝试其他关键词或分类。</div>`
            : `
          <div class="aui-list-group">
            <div class="aui-list-header">
              <span>成果列表 · ${esc(state.researchType)}</span>
              <span>匹配 ${filtered.length} 项</span>
            </div>
            ${filtered
              .map(
                (pub, idx) => `
              <article class="aui-list-row pub-row-aui">
                <div class="pub-left-col">
                  <span class="pub-year">${esc(pub.year)}</span>
                  <span class="tag">${esc(pub.type)}</span>
                </div>
                <div>
                  <h3 class="pub-title">${esc(pub.title)}</h3>
                  <div class="pub-authors">${esc(pub.authors)}</div>
                  <div class="pub-venue">${esc(pub.venue)}</div>
                  <p class="pub-abstract">${esc(pub.abstract)}</p>
                  <div class="pub-actions">
                    <button class="btn btn-outline btn-sm" type="button" data-copy-citation="${idx}">
                      复制标准引用
                    </button>
                    ${
                      pub.pdfUrl
                        ? `<a class="btn btn-outline btn-sm" href="${esc(pub.pdfUrl)}" target="_blank" rel="noopener">PDF 全文 ↗</a>`
                        : ""
                    }
                    ${
                      pub.doiUrl
                        ? `<a class="btn btn-outline btn-sm" href="${esc(pub.doiUrl)}" target="_blank" rel="noopener">出版记录 / DOI ↗</a>`
                        : ""
                    }
                    ${
                      pub.dataUrl
                        ? `<a class="btn btn-outline btn-sm" href="${esc(pub.dataUrl)}" target="_blank" rel="noopener">${esc(pub.dataLabel || "配套数据")} ↗</a>`
                        : ""
                    }
                  </div>
                </div>
              </article>
            `
              )
              .join("")}
          </div>
        `
        }
      </div>
    `;
  }

  // --------------------------------------------------------------------------
  // 页面 7：合作与基金支持 (Cooperation & Funding) —— 学术合作机构 + 获批项目 + 企业资助伙伴
  // --------------------------------------------------------------------------
  function renderFunding() {
    const funding = DATA.funding || { intro: "", cooperations: [], projects: [], sponsors: [] };
    const cooperations = funding.cooperations || [];
    const projects = funding.projects || [];
    const sponsors = funding.sponsors || [];
    const totalCount = cooperations.length + projects.length + sponsors.length;

    return `
      ${renderPageHeader("Cooperation & Funding", "合作与基金支持", funding.intro, `${totalCount} 项合作与资助`)}

      <div class="container">
        <section class="funding-block">
          <div class="funding-block-head">
            <div>
              <h2 class="funding-block-title">学术合作机构</h2>
              <p class="funding-block-sub">与兄弟高校院所开展数智史学、书院文献与科举史跨校合作研究</p>
            </div>
            <span class="page-count-badge">${cooperations.length} 家</span>
          </div>

          ${
            cooperations.length === 0
              ? `<div class="empty-state">学术合作机构整理中。</div>`
              : `
            <div class="card-grid-2">
              ${cooperations
                .map(
                  (c) => `
                <article class="card">
                  <div class="card-body">
                    <div class="card-meta" style="margin-bottom:8px;">
                      <span class="tag">${esc(c.category || "学术合作")}</span>
                      ${c.lead ? `<span>负责老师：<strong>${esc(c.lead)}</strong></span>` : ""}
                    </div>
                    <h3 class="card-title">${esc(c.name)}</h3>
                    ${c.description ? `<p class="card-desc">${esc(c.description)}</p>` : ""}
                  </div>
                </article>
              `
                )
                .join("")}
            </div>
          `
          }
        </section>

        <section class="funding-block">
          <div class="funding-block-head">
            <div>
              <h2 class="funding-block-title">获批项目</h2>
              <p class="funding-block-sub">国家级、省部级及高校专项科研与拔尖人才培养立项</p>
            </div>
            <span class="page-count-badge">${projects.length} 项</span>
          </div>

          ${
            projects.length === 0
              ? `<div class="empty-state">获批项目清单整理中，可在 data/site-content.js 的 funding.projects 中补充。</div>`
              : `
            <div class="aui-list-group">
              <div class="aui-list-header">
                <span>立项清单</span>
                <span>按立项年份排序</span>
              </div>
              ${projects
                .map(
                  (p) => `
                <article class="aui-list-row funding-row">
                  <div class="pub-left-col">
                    <span class="pub-year">${esc(p.year || "—")}</span>
                    ${p.level ? `<span class="tag">${esc(p.level)}</span>` : ""}
                  </div>
                  <div>
                    <div class="event-title-row">
                      <h3 class="pub-title" style="margin:0;">${esc(p.title)}</h3>
                    </div>
                    <div class="funding-source">${esc(p.source)}</div>
                    ${
                      p.pi || p.code
                        ? `
                      <div class="funding-meta-line">
                        ${p.pi ? `<span>负责人：${esc(p.pi)}</span>` : ""}
                        ${p.code ? `<span style="font-family:var(--font-mono);">编号：${esc(p.code)}</span>` : ""}
                      </div>
                    `
                        : ""
                    }
                    ${p.summary ? `<p class="pub-abstract" style="margin:8px 0 0;">${esc(p.summary)}</p>` : ""}
                  </div>
                  <div>
                    ${p.status ? `<span class="badge ${badgeClass(p.status)}">${esc(p.status)}</span>` : ""}
                  </div>
                </article>
              `
                )
                .join("")}
            </div>
          `
          }
        </section>

        <section class="funding-block">
          <div class="funding-block-head">
            <div>
              <h2 class="funding-block-title">企业资助与赞助伙伴</h2>
              <p class="funding-block-sub">感谢社会企业、公益基金及合作机构对平台研发与学术活动的支持</p>
            </div>
            <span class="page-count-badge">${sponsors.length} 家</span>
          </div>

          ${
            sponsors.length === 0
              ? `<div class="empty-state">企业资助与赞助伙伴名单整理中，可在 data/site-content.js 的 funding.sponsors 中补充。</div>`
              : `
            <div class="card-grid-3">
              ${sponsors
                .map(
                  (s) => `
                <article class="card">
                  <div class="aui-card-stage-wrap">
                    <div class="aui-card-stage">
                      <div class="partner-logo-stage">
                        ${
                          s.logo
                            ? `<img src="${esc(s.logo)}" alt="${esc(s.name)}" style="max-height:46px;" />`
                            : `<span>${esc(s.name)}</span>`
                        }
                      </div>
                      ${
                        s.category
                          ? `<div class="stage-badges"><span class="stage-pill">${esc(s.category)}</span></div>`
                          : ""
                      }
                    </div>
                  </div>
                  <div class="card-body">
                    <h3 class="card-title">${esc(s.name)}</h3>
                    <p class="card-desc">${esc(s.support || "")}</p>
                    <div class="card-footer">
                      <span style="font-size:0.78rem;color:var(--ink-muted);">资助支持方</span>
                      ${
                        s.website
                          ? `<a class="btn btn-outline btn-sm" href="${esc(s.website)}" target="_blank" rel="noopener">访问官网 ↗</a>`
                          : `<span style="font-size:0.76rem;color:var(--ink-muted);">致谢支持</span>`
                      }
                    </div>
                  </div>
                </article>
              `
                )
                .join("")}
            </div>
          `
          }
        </section>

        <div class="aui-callout">
          <div class="aui-callout-main">
            <span class="aui-callout-pill">合作与资助</span>
            <span>欢迎高校、研究机构与企业就数智史学研究、平台共建及人才培养开展项目合作与资助支持。</span>
          </div>
          ${
            DATA.lab.email
              ? `<a class="btn btn-outline btn-sm btn-pill" href="mailto:${esc(DATA.lab.email)}">邮件联系 ▸</a>`
              : `<button class="btn btn-outline btn-sm btn-pill" type="button" data-open-wechat="true">联系实验室 ▸</button>`
          }
        </div>
      </div>
    `;
  }

  // --------------------------------------------------------------------------
  // 页面 8：使用说明 (User Guide) —— AffectUI Docs 透明侧边目录 + FAQ 手风琴
  // --------------------------------------------------------------------------
  function renderGuide() {
    return `
      ${renderPageHeader("Documentation & FAQ", "使用说明", DATA.guide.intro, `${DATA.guide.sections.length} 个章节`)}

      <div class="container">
        <div class="guide-layout">
          <aside class="guide-toc" aria-label="文档目录">
            <div class="guide-toc-title">本页目录</div>
            ${DATA.guide.sections
              .map(
                (sec) => `
              <a href="javascript:void(0)" data-scroll-to="guide-${esc(sec.id)}">${esc(sec.title)}</a>
            `
              )
              .join("")}
          </aside>

          <div class="guide-content">
            ${DATA.guide.sections
              .map(
                (sec) => `
              <section class="guide-section" id="guide-${esc(sec.id)}">
                <h2>${esc(sec.title)}</h2>
                ${(sec.content || []).map((p) => `<p>${esc(p)}</p>`).join("")}
                ${
                  sec.bullets
                    ? `<ul class="guide-bullets">${sec.bullets.map((b) => `<li>${esc(b)}</li>`).join("")}</ul>`
                    : ""
                }
                ${
                  sec.faqs
                    ? `
                  <div class="aui-faq-list">
                    ${sec.faqs
                      .map(
                        (f, fIdx) => `
                      <details class="aui-faq-item" ${fIdx === 0 ? "open" : ""}>
                        <summary>${esc(f.q)}</summary>
                        <p class="aui-faq-answer">${esc(f.a)}</p>
                      </details>
                    `
                      )
                      .join("")}
                  </div>
                `
                    : ""
                }
              </section>
            `
              )
              .join("")}
          </div>
        </div>
      </div>
    `;
  }

  // --------------------------------------------------------------------------
  // 弹窗：沉浸展览 / 影游宣传片详情
  // --------------------------------------------------------------------------
  function openExhibitionModal(id) {
    const item = DATA.exhibitions.items.find((x) => x.id === id);
    if (!item) return;

    modalTitle.textContent = item.title;
    let mediaBlock = "";

    const hasPlayableVideo = Boolean(item.videoUrl && /\.(mp4|webm|mov)(\?|$)/i.test(item.videoUrl));
    if (item.mediaType === "video" || hasPlayableVideo) {
      if (hasPlayableVideo) {
        mediaBlock = `<video controls playsinline preload="metadata"${item.cover ? ` poster="${esc(item.cover)}"` : ""} style="width:100%;max-height:56vh;background:#000;border-radius:8px;margin-bottom:16px;display:block;" src="${esc(item.videoUrl)}"></video>`;
        if (item.secondaryVideoUrl) {
          mediaBlock += `
            <div style="margin-bottom:16px;">
              <div style="font-size:0.82rem;font-weight:600;color:var(--ink-secondary);margin-bottom:6px;">${esc(item.secondaryVideoLabel || "更多版本视频")}</div>
              <video controls playsinline preload="metadata" style="width:100%;max-height:56vh;background:#000;border-radius:8px;display:block;" src="${esc(item.secondaryVideoUrl)}"></video>
            </div>
          `;
        }
      } else if (item.videoUrl) {
        mediaBlock = `
          <div class="video-placeholder-box">
            <div style="margin-bottom:12px;">已配置外部宣传片链接</div>
            <a class="btn btn-primary" href="${esc(item.videoUrl)}" target="_blank" rel="noopener">前往播放宣传片 ↗</a>
          </div>
        `;
      } else {
        mediaBlock = `
          <div class="video-placeholder-box">
            <div style="font-size:1.5rem;margin-bottom:8px;">▶</div>
            <div style="font-weight:600;margin-bottom:6px;">先导片授权整理中</div>
            <div style="font-size:0.84rem;opacity:0.75;">
              当前展示项目图文简介，正式视频文件完成核验与授权后将在此开放播放。
            </div>
          </div>
        `;
      }
    } else if (item.cover) {
      mediaBlock = `
        <div style="margin-bottom:16px;text-align:center;background:var(--bg-subtle);border-radius:8px;padding:12px;">
          <img src="${esc(item.cover)}" alt="${esc(item.title)}" style="max-width:100%;max-height:62vh;object-fit:contain;border-radius:6px;margin:0 auto;display:block;" />
        </div>
      `;
    }

    modalBody.innerHTML = `
      ${mediaBlock}
      <div class="card-meta" style="margin-bottom:14px;">
        <span class="tag">${esc(item.category)}</span>
        <span>${esc(item.date)} · ${esc(item.location)}</span>
        ${item.experienceStatus ? `<span class="badge badge-beta">${esc(item.experienceStatus)}</span>` : ""}
      </div>
      ${
        item.authors
          ? `<p style="margin:0 0 12px;font-size:0.88rem;color:var(--ink-secondary);"><strong>作者：</strong>${esc(item.authors)}${item.advisors ? `　｜　<strong>指导老师：</strong>${esc(item.advisors)}` : ""}</p>`
          : ""
      }
      <p style="margin-top:0;color:var(--ink-primary);line-height:1.8;">${esc(item.details || item.summary)}</p>
      <div class="card-tags" style="margin-top:14px;">
        ${(item.tags || []).map((t) => `<span class="tag">${esc(t)}</span>`).join("")}
      </div>
      ${
        item.externalLink
          ? `<div style="margin-top:16px;"><a class="btn btn-primary btn-sm" href="${esc(item.externalLink)}" target="_blank" rel="noopener">前往体验入口 ↗</a></div>`
          : ""
      }
    `;

    detailModal.classList.add("open");
    detailModal.setAttribute("aria-hidden", "false");
  }

  function closeModal() {
    detailModal.classList.remove("open");
    detailModal.setAttribute("aria-hidden", "true");
    modalBody.innerHTML = "";
  }

  // --------------------------------------------------------------------------
  // 路由与事件绑定
  // --------------------------------------------------------------------------
  const ROUTES = {
    home: renderHome,
    team: renderTeam,
    platforms: renderPlatforms,
    training: renderTraining,
    exhibitions: renderExhibitions,
    research: renderResearch,
    funding: renderFunding,
    guide: renderGuide
  };

  function getCurrentRoute() {
    const hash = window.location.hash.replace(/^#\/?/, "").split("?")[0];
    return ROUTES[hash] ? hash : "home";
  }

  function renderCurrentPage(shouldScrollTop = true) {
    if (cleanupHomeWheel) cleanupHomeWheel();
    if (cleanupHomeHero) cleanupHomeHero();
    if (cleanupPlatformDeck) cleanupPlatformDeck();

    const route = getCurrentRoute();
    const isMobile = (window.innerWidth || 1280) <= 768;
    const isWheelPage = route === "exhibitions" && state.exhibitionView === "wheel" && !isMobile;
    document.body.classList.remove("is-home-portal");
    document.body.classList.toggle("is-exhibitions-wheel", isWheelPage);
    document.body.classList.toggle("is-home-page", route === "home");
    document.body.classList.remove("nav-hidden");

    if (route === "exhibitions" && isMobile && state.exhibitionView === "wheel") {
      state.exhibitionView = "grid";
    }

    appRoot.innerHTML = ROUTES[route]();

    // 更新导航激活状态
    document.querySelectorAll(".nav-link").forEach((link) => {
      link.classList.toggle("active", link.dataset.route === route);
    });

    // 关闭移动端菜单
    siteNav.classList.remove("open");

    if (route === "home") {
      initHomeHero();
    }

    if (isWheelPage) {
      initHomeWheel();
    } else {
      if (route === "platforms") {
        initPlatformDeck();
      }
      if (shouldScrollTop) {
        window.scrollTo({ top: 0, behavior: "instant" });
      }
    }
  }

  // 全局事件委托
  appRoot.addEventListener("click", (e) => {
    const homeTabBtn = e.target.closest("[data-home-tab]");
    if (homeTabBtn) {
      state.homeTab = homeTabBtn.dataset.homeTab;
      renderCurrentPage(false);
      return;
    }

    const homeFilterBtn = e.target.closest("[data-home-filter]");
    if (homeFilterBtn) {
      const next = homeFilterBtn.dataset.homeFilter;
      state.homeFilter = state.homeFilter === next ? "全部" : next;
      renderCurrentPage(false);
      return;
    }

    const goRouteEl = e.target.closest("[data-go-route]");
    if (goRouteEl) {
      window.location.hash = `#/${goRouteEl.dataset.goRoute}`;
      return;
    }

    const exhViewBtn = e.target.closest("[data-exh-view]");
    if (exhViewBtn) {
      state.exhibitionView = exhViewBtn.dataset.exhView;
      renderCurrentPage(true);
      return;
    }

    const teamBtn = e.target.closest("[data-team-tab]");
    if (teamBtn) {
      state.teamTab = teamBtn.dataset.teamTab;
      renderCurrentPage(false);
      return;
    }

    const exhBtn = e.target.closest("[data-exh-cat]");
    if (exhBtn) {
      state.exhibitionCat = exhBtn.dataset.exhCat;
      renderCurrentPage(false);
      return;
    }

    const trainBtn = e.target.closest("[data-train-cat]");
    if (trainBtn) {
      state.trainingCat = trainBtn.dataset.trainCat;
      renderCurrentPage(false);
      return;
    }

    const platBtn = e.target.closest("[data-platform-cat]");
    if (platBtn) {
      state.platformCat = platBtn.dataset.platformCat;
      state.platformSlideIndex = 0;
      state.platformDetailId = null;
      renderCurrentPage(false);
      return;
    }

    const pptDirBtn = e.target.closest("[data-ppt-dir]");
    if (pptDirBtn) {
      stepPlatformSlide(Number(pptDirBtn.dataset.pptDir) || 0);
      return;
    }

    const pptGotoBtn = e.target.closest("[data-ppt-goto]");
    if (pptGotoBtn) {
      const targetIdx = Number(pptGotoBtn.dataset.pptGoto);
      const deck = appRoot.querySelector(".ppt-deck");
      if (deck && !Number.isNaN(targetIdx)) {
        if (deck.dataset.pptMode === "detail") {
          state.platformDetailSlideIndex = targetIdx;
        } else {
          state.platformSlideIndex = targetIdx;
        }
        renderCurrentPage(false);
      }
      return;
    }

    const openPlatformEl = e.target.closest("[data-open-platform]");
    if (openPlatformEl) {
      const vp = document.getElementById("pptViewport");
      if (vp && vp.dataset.justDragged === "1") return;
      state.platformDetailId = openPlatformEl.dataset.openPlatform;
      state.platformDetailSlideIndex = 0;
      renderCurrentPage(true);
      return;
    }

    const backPlatformEl = e.target.closest("[data-platform-back]");
    if (backPlatformEl) {
      state.platformDetailId = null;
      renderCurrentPage(true);
      return;
    }

    const resBtn = e.target.closest("[data-research-type]");
    if (resBtn) {
      state.researchType = resBtn.dataset.researchType;
      renderCurrentPage(false);
      return;
    }

    const openWechatBtn = e.target.closest("[data-open-wechat]");
    if (openWechatBtn) {
      openWechatModal();
      return;
    }

    const openExhBtn = e.target.closest("[data-open-exhibition]");
    if (openExhBtn) {
      openExhibitionModal(openExhBtn.dataset.openExhibition);
      return;
    }

    const posterBtn = e.target.closest("[data-open-poster]");
    if (posterBtn) {
      modalTitle.textContent = posterBtn.dataset.posterTitle || "活动海报";
      modalBody.innerHTML = `
        <div style="text-align:center;">
          <img src="${esc(posterBtn.dataset.openPoster)}" alt="${esc(posterBtn.dataset.posterTitle || "活动海报")}" style="max-width:100%;max-height:76vh;object-fit:contain;border-radius:6px;margin:0 auto;display:block;" />
        </div>
      `;
      detailModal.classList.add("open");
      detailModal.setAttribute("aria-hidden", "false");
      return;
    }

    const copyBtn = e.target.closest("[data-copy-citation]");
    if (copyBtn) {
      const q = state.researchQuery.trim().toLowerCase();
      const filtered = DATA.research.items.filter((item) => {
        const matchType = state.researchType === "全部" || item.type === state.researchType;
        const matchQuery =
          !q ||
          item.title.toLowerCase().includes(q) ||
          item.authors.toLowerCase().includes(q) ||
          item.venue.toLowerCase().includes(q) ||
          item.abstract.toLowerCase().includes(q);
        return matchType && matchQuery;
      });
      const target = filtered[Number(copyBtn.dataset.copyCitation)];
      if (target && navigator.clipboard) {
        navigator.clipboard
          .writeText(target.citation)
          .then(() => showToast("已复制标准学术引用格式"))
          .catch(() => showToast("复制失败，请手动选中复制"));
      } else if (target) {
        showToast("引文：" + target.citation);
      }
      return;
    }

    const toastBtn = e.target.closest("[data-toast]");
    if (toastBtn) {
      showToast(toastBtn.dataset.toast);
      return;
    }

    const scrollBtn = e.target.closest("[data-scroll-to]");
    if (scrollBtn) {
      const targetEl = document.getElementById(scrollBtn.dataset.scrollTo);
      if (targetEl) {
        targetEl.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }
  });

  // 研究成果搜索框监听
  appRoot.addEventListener("input", (e) => {
    if (e.target && e.target.id === "researchSearch") {
      state.researchQuery = e.target.value;
      const cursorPos = e.target.selectionStart;
      renderCurrentPage(false);
      const nextInput = document.getElementById("researchSearch");
      if (nextInput) {
        nextInput.focus();
        nextInput.setSelectionRange(cursorPos, cursorPos);
      }
    }
  });

  // 弹窗与菜单监听
  modalCloseBtn.addEventListener("click", closeModal);
  detailModal.addEventListener("click", (e) => {
    if (e.target === detailModal) closeModal();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeModal();
  });

  menuToggle.addEventListener("click", () => {
    siteNav.classList.toggle("open");
  });

  const closeNoticeBtn = document.getElementById("closeNoticeBtn");
  if (closeNoticeBtn) {
    closeNoticeBtn.addEventListener("click", () => {
      document.getElementById("templateNotice").style.display = "none";
    });
  }

  const headerQrBtn = document.getElementById("headerQrBtn");
  if (headerQrBtn) {
    headerQrBtn.addEventListener("click", openWechatModal);
  }

  // MeetCleo 风格滚动联动顶栏：下滑收起中间胶囊导航，上滑流畅显现
  let lastScrollY = window.scrollY || 0;
  window.addEventListener(
    "scroll",
    () => {
      if (document.body.classList.contains("is-exhibitions-wheel")) return;
      const y = window.scrollY || 0;
      if (y > 96 && y > lastScrollY + 4) {
        document.body.classList.add("nav-hidden");
      } else if (y < lastScrollY - 4 || y <= 48) {
        document.body.classList.remove("nav-hidden");
      }
      lastScrollY = y;
    },
    { passive: true }
  );

  function resetRouteState(route) {
    if (route === "home") {
      state.homeTab = "overview";
      state.homeFilter = "全部";
    } else if (route === "team") {
      state.teamTab = "research";
    } else if (route === "platforms") {
      state.platformDetailId = null;
      state.platformSlideIndex = 0;
      state.platformDetailSlideIndex = 0;
    } else if (route === "exhibitions") {
      state.exhibitionCat = "全部";
      state.exhibitionView = "wheel";
    } else if (route === "training") {
      state.trainingCat = "全部";
    } else if (route === "research") {
      state.researchType = "全部";
      state.researchQuery = "";
    }
  }

  // 点击顶部导航栏或页脚一级导航时，始终重置并回到对应一级主页面
  document.addEventListener("click", (e) => {
    const navTarget = e.target.closest(".site-nav .nav-link, .footer-links a[data-nav-reset], .portal-nav-link");
    if (!navTarget) return;
    const targetRoute = navTarget.dataset.route || navTarget.dataset.navReset;
    if (!targetRoute || !ROUTES[targetRoute]) return;
    resetRouteState(targetRoute);
    const currentRoute = getCurrentRoute();
    if (currentRoute === targetRoute) {
      e.preventDefault();
      renderCurrentPage(true);
    }
  });

  window.addEventListener("hashchange", () => renderCurrentPage(true));

  // 初始化启动
  initChrome();
  renderCurrentPage(true);
})();
