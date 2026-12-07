/**
 * 数字历史实验室官网 · 管理员后台逻辑
 * 支持：
 * 1. 管理员账号登录与会话校验（对接 server.js 的 /api/login）
 * 2. 对全部栏目条目进行：新增、修改、删除、上下排序
 * 3. 本地图片直传到 assets/images/
 * 4. 一键保存到 data/site-content.js（同时支持离线导出备份）
 */

(function () {
  const TOKEN_KEY = "history_lab_admin_token";
  const USER_KEY = "history_lab_admin_user";

  // 深拷贝一份可编辑数据
  let content = JSON.parse(JSON.stringify(window.SITE_CONTENT || {}));
  let serverOnline = false;
  let authToken = sessionStorage.getItem(TOKEN_KEY) || "";
  let currentUser = sessionStorage.getItem(USER_KEY) || "";
  let currentSection = "lab";
  let isDirty = false;
  let searchKeyword = "";

  // DOM 引用
  const loginScreen = document.getElementById("loginScreen");
  const adminShell = document.getElementById("adminShell");
  const loginForm = document.getElementById("loginForm");
  const loginError = document.getElementById("loginError");
  const modeHint = document.getElementById("modeHint");
  const currentUserLabel = document.getElementById("currentUserLabel");
  const saveStatusBadge = document.getElementById("saveStatusBadge");
  const adminMain = document.getElementById("adminMain");
  const editorModal = document.getElementById("editorModal");
  const editorModalTitle = document.getElementById("editorModalTitle");
  const editorModalBody = document.getElementById("editorModalBody");
  const editorModalClose = document.getElementById("editorModalClose");
  const adminToast = document.getElementById("adminToast");

  // --------------------------------------------------------------------------
  // 通用工具函数
  // --------------------------------------------------------------------------
  function esc(str) {
    if (str === null || str === undefined) return "";
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  let toastTimer = null;
  function showToast(msg) {
    adminToast.textContent = msg;
    adminToast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => adminToast.classList.remove("show"), 2600);
  }

  function setDirty(dirty) {
    isDirty = dirty;
    if (dirty) {
      saveStatusBadge.textContent = "有未保存更改";
      saveStatusBadge.className = "status-pill status-dirty";
    } else {
      saveStatusBadge.textContent = "已同步保存";
      saveStatusBadge.className = "status-pill status-saved";
    }
  }

  function serializeJs(obj) {
    const header = [
      "/**",
      " * ============================================================================",
      " * 历史实验室官网 · 内容数据配置文件 (SITE_CONTENT)",
      ` * 导出时间：${new Date().toLocaleString("zh-CN", { hour12: false })}`,
      " * ============================================================================",
      " */",
      ""
    ].join("\n");
    return `${header}\nwindow.SITE_CONTENT = ${JSON.stringify(obj, null, 2)};\n`;
  }

  function downloadBackup() {
    const blob = new Blob([serializeJs(content)], { type: "application/javascript;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "site-content.js";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast("已导出 site-content.js 备份文件");
  }

  // --------------------------------------------------------------------------
  // 各列表栏目 Schema 定义（统一驱动渲染 + 新增 + 修改 + 删除 + 排序）
  // --------------------------------------------------------------------------
  const SECTION_CONFIGS = {
    team_research: {
      title: "研究团队",
      desc: "管理实验室主任、研究员、博士后与客座学者条目。",
      getList: () => content.team.research,
      setList: (arr) => (content.team.research = arr),
      summaryTitle: (item) => item.name || "未命名成员",
      summaryMeta: (item) => [item.role, item.affiliation, item.email].filter(Boolean),
      summaryDesc: (item) => item.focus || item.bio || "",
      fields: [
        { key: "name", label: "姓名", type: "text", required: true, placeholder: "例如：张明远" },
        { key: "role", label: "职称 / 职务", type: "text", required: true, placeholder: "例如：实验室主任 / 教授" },
        { key: "affiliation", label: "所属院系 / 单位", type: "text", placeholder: "例如：历史学院" },
        { key: "email", label: "联系邮箱", type: "text", placeholder: "name@example.edu.cn" },
        { key: "focus", label: "研究方向", type: "text", placeholder: "例如：历史地理信息系统、史料计量" },
        { key: "bio", label: "个人简介", type: "textarea", placeholder: "简要介绍学术背景与代表项目..." },
        { key: "link", label: "个人主页链接（选填）", type: "text", placeholder: "https://..." },
        { key: "image", label: "头像图片", type: "image", placeholder: "assets/images/..." }
      ]
    },
    team_partners: {
      title: "产业伙伴",
      desc: "管理合作文博机构、科技影游企业与出版数据伙伴。",
      getList: () => content.team.partners,
      setList: (arr) => (content.team.partners = arr),
      summaryTitle: (item) => item.name || "未命名机构",
      summaryMeta: (item) => [item.category, item.cooperation].filter(Boolean),
      summaryDesc: (item) => item.description || "",
      fields: [
        { key: "name", label: "机构 / 企业名称", type: "text", required: true, placeholder: "例如：XX市历史博物馆" },
        { key: "category", label: "机构类型", type: "text", required: true, placeholder: "文博机构 / 科技与影游企业 / 出版机构" },
        { key: "cooperation", label: "合作领域", type: "text", placeholder: "例如：沉浸特展联合策展" },
        { key: "description", label: "合作简介", type: "textarea" },
        { key: "website", label: "官网链接（选填）", type: "text", placeholder: "https://..." },
        { key: "logo", label: "机构 Logo 图片", type: "image", placeholder: "assets/images/..." }
      ]
    },
    team_students: {
      title: "学生团队",
      desc: "管理博士生、硕士生与本科生研究助理信息。",
      getList: () => content.team.students,
      setList: (arr) => (content.team.students = arr),
      summaryTitle: (item) => item.name || "未命名学生",
      summaryMeta: (item) => [item.degree, item.major].filter(Boolean),
      summaryDesc: (item) => item.project || "",
      fields: [
        { key: "name", label: "姓名", type: "text", required: true },
        { key: "degree", label: "学历与年级", type: "text", required: true, placeholder: "例如：硕士研究生 · 2025级" },
        { key: "major", label: "专业方向", type: "text", placeholder: "例如：历史学 / 数字媒体技术" },
        { key: "project", label: "参与项目 / 研究方向", type: "textarea" },
        { key: "image", label: "头像图片", type: "image", placeholder: "assets/images/..." }
      ]
    },
    exhibitions: {
      title: "沉浸展览",
      desc: "管理沉浸式课程、工作坊及影游宣传片项目。",
      getList: () => content.exhibitions.items,
      setList: (arr) => (content.exhibitions.items = arr),
      summaryTitle: (item) => item.title || "未命名展览",
      summaryMeta: (item) => [item.category, item.date, item.location].filter(Boolean),
      summaryDesc: (item) => item.summary || "",
      fields: [
        { key: "title", label: "项目标题", type: "text", required: true },
        { key: "category", label: "分类", type: "select", options: ["课程", "工作坊", "影游宣传片"], required: true },
        { key: "mediaType", label: "展示类型", type: "select", options: ["image", "video"], optionLabels: { image: "图文展览 (image)", video: "视频宣传片 (video)" } },
        { key: "date", label: "时间 / 时长", type: "text", placeholder: "例如：2026 春季学期 或 2026.05 · 02:45" },
        { key: "location", label: "地点 / 出品方", type: "text", placeholder: "例如：实验室 402 展演空间" },
        { key: "tags", label: "标签（逗号分隔）", type: "tags", placeholder: "例如：空间叙事, UE5 实时渲染, 策展实践" },
        { key: "summary", label: "卡片简介", type: "textarea", required: true },
        { key: "details", label: "弹窗详细介绍", type: "textarea" },
        { key: "cover", label: "封面海报图", type: "image", placeholder: "assets/images/..." },
        { key: "videoUrl", label: "宣传片链接（本地 MP4 或 B站链接）", type: "text", placeholder: "assets/videos/demo.mp4 或 https://..." },
        { key: "externalLink", label: "外部扩展链接（选填）", type: "text", placeholder: "https://..." }
      ]
    },
    training: {
      title: "培训与学术活动",
      desc: "管理会议、讲座与实操工作坊日程。",
      getList: () => content.training.items,
      setList: (arr) => (content.training.items = arr),
      summaryTitle: (item) => item.title || "未命名活动",
      summaryMeta: (item) => [item.category, item.status, item.date, item.location].filter(Boolean),
      summaryDesc: (item) => item.summary || "",
      fields: [
        { key: "title", label: "活动标题", type: "text", required: true },
        { key: "category", label: "类型", type: "select", options: ["会议", "讲座", "工作坊"], required: true },
        { key: "status", label: "状态", type: "select", options: ["报名中", "筹备中", "已结束"], required: true },
        { key: "date", label: "日期与时间", type: "text", required: true, placeholder: "例如：2026.06.12 14:30" },
        { key: "speakerOrHost", label: "主讲人 / 主办方", type: "text", placeholder: "例如：主讲人：陈某某 教授" },
        { key: "location", label: "地点 / 形式", type: "text", placeholder: "例如：人文楼 201 报告厅 / 线上同步" },
        { key: "summary", label: "活动摘要", type: "textarea", required: true },
        { key: "linkLabel", label: "按钮文案", type: "text", placeholder: "例如：查看议程 / 报名入口" },
        { key: "link", label: "跳转链接（选填）", type: "text", placeholder: "https://..." }
      ]
    },
    platforms: {
      title: "数字平台 / 工具",
      desc: "管理实验室研发的检索平台、时空工具与开源软件。",
      getList: () => content.platforms.items,
      setList: (arr) => (content.platforms.items = arr),
      summaryTitle: (item) => item.name || "未命名平台",
      summaryMeta: (item) => [item.category, item.status, item.version].filter(Boolean),
      summaryDesc: (item) => item.summary || "",
      fields: [
        { key: "name", label: "平台 / 工具名称", type: "text", required: true },
        { key: "enName", label: "英文简称 / 代号", type: "text", placeholder: "例如：HISTO-LENS" },
        { key: "category", label: "分类", type: "text", required: true, placeholder: "检索平台 / 时空可视化 / 数据处理工具 / 展览与叙事" },
        { key: "status", label: "状态", type: "select", options: ["已上线", "内测中", "开源工具"], required: true },
        { key: "version", label: "版本号", type: "text", placeholder: "例如：v1.2" },
        { key: "tags", label: "技术标签（逗号分隔）", type: "tags", placeholder: "例如：语义检索, 知识图谱" },
        { key: "summary", label: "核心简介", type: "textarea", required: true },
        { key: "features", label: "功能亮点（每行一条）", type: "lines", placeholder: "每行输入一条特性说明..." },
        { key: "demoUrl", label: "在线访问地址", type: "text", placeholder: "https://..." },
        { key: "docsUrl", label: "使用说明链接", type: "text", placeholder: "#/guide 或外部文档 URL" },
        { key: "repoUrl", label: "开源仓库地址（选填）", type: "text", placeholder: "https://github.com/..." }
      ]
    },
    research: {
      title: "研究成果",
      desc: "管理学术论文、专著报告、开放数据集及获奖记录。",
      getList: () => content.research.items,
      setList: (arr) => (content.research.items = arr),
      summaryTitle: (item) => item.title || "未命名成果",
      summaryMeta: (item) => [String(item.year || ""), item.type, item.authors].filter(Boolean),
      summaryDesc: (item) => item.venue || item.abstract || "",
      fields: [
        { key: "title", label: "成果标题", type: "text", required: true },
        { key: "year", label: "发表年份", type: "number", required: true, placeholder: "2026" },
        { key: "type", label: "成果类型", type: "select", options: ["学术论文", "专著与报告", "数据集", "获奖与专利"], required: true },
        { key: "authors", label: "作者 / 完成团队", type: "text", required: true },
        { key: "venue", label: "期刊 / 出版社 / 数据仓储", type: "text", required: true },
        { key: "abstract", label: "成果摘要", type: "textarea" },
        { key: "citation", label: "标准学术引用格式（用于一键复制）", type: "textarea" },
        { key: "pdfUrl", label: "PDF 全文链接（选填）", type: "text", placeholder: "assets/docs/... 或 https://..." },
        { key: "doiUrl", label: "DOI / 数据集访问链接（选填）", type: "text", placeholder: "https://doi.org/..." }
      ]
    },
    guide: {
      title: "使用说明",
      desc: "管理官网使用说明文档章节、要点清单与常见问题 (FAQ)。",
      getList: () => content.guide.sections,
      setList: (arr) => (content.guide.sections = arr),
      summaryTitle: (item) => item.title || "未命名章节",
      summaryMeta: (item) => [
        item.id ? `锚点: ${item.id}` : "",
        item.faqs ? `含 ${item.faqs.length} 条 FAQ` : `含 ${(item.content || []).length} 段正文`
      ].filter(Boolean),
      summaryDesc: (item) => (item.content && item.content[0]) || (item.faqs && item.faqs[0] && item.faqs[0].q) || "",
      fields: [
        { key: "title", label: "章节标题", type: "text", required: true, placeholder: "例如：一、数字平台访问与账号申请" },
        { key: "id", label: "章节英文标识（用于目录跳转）", type: "text", required: true, placeholder: "例如：access / citation / faq" },
        { key: "content", label: "正文段落（每行一段）", type: "lines", placeholder: "每行输入一段正文说明..." },
        { key: "bullets", label: "要点列表（每行一条，选填）", type: "lines", placeholder: "每行输入一条要点..." },
        {
          key: "faqs",
          label: "常见问题 FAQ（选填，每行按「问题｜回答」格式书写）",
          type: "faqs",
          placeholder: "例如：如何预约参观？｜请提前五个工作日发送邮件至实验室邮箱。"
        }
      ]
    }
  };

  // --------------------------------------------------------------------------
  // 侧边栏计数更新
  // --------------------------------------------------------------------------
  function updateSidebarCounts() {
    Object.keys(SECTION_CONFIGS).forEach((key) => {
      const el = document.getElementById(`count-${key}`);
      if (el) {
        const list = SECTION_CONFIGS[key].getList() || [];
        el.textContent = list.length;
      }
    });
  }

  // --------------------------------------------------------------------------
  // 渲染：实验室基础信息与主页设置
  // --------------------------------------------------------------------------
  function renderLabSection() {
    const lab = content.lab;
    const home = content.home;

    adminMain.innerHTML = `
      <div class="panel-header">
        <div>
          <h1 class="panel-title">实验室基础信息与主页</h1>
          <p class="panel-desc">修改后点击右上角「保存更改到官网」即可立即生效。</p>
        </div>
      </div>

      <form id="labSettingsForm" class="admin-form">
        <div class="form-card">
          <h2 class="form-card-title">一、实验室名称与联系信息</h2>
          <div class="form-grid-2">
            <div class="form-group">
              <label>实验室中文名称</label>
              <input name="lab.name" type="text" value="${esc(lab.name)}" />
            </div>
            <div class="form-group">
              <label>实验室英文名称</label>
              <input name="lab.englishName" type="text" value="${esc(lab.englishName)}" />
            </div>
            <div class="form-group">
              <label>隶属高校 / 学院</label>
              <input name="lab.affiliation" type="text" value="${esc(lab.affiliation)}" />
            </div>
            <div class="form-group">
              <label>官方邮箱</label>
              <input name="lab.email" type="text" value="${esc(lab.email)}" />
            </div>
            <div class="form-group">
              <label>联系电话</label>
              <input name="lab.phone" type="text" value="${esc(lab.phone)}" />
            </div>
            <div class="form-group">
              <label>办公地址</label>
              <input name="lab.address" type="text" value="${esc(lab.address)}" />
            </div>
          </div>
          <div class="form-group" style="margin-top:14px;">
            <label>主页主标题 / 实验室标语</label>
            <input name="lab.tagline" type="text" value="${esc(lab.tagline)}" />
          </div>
          <div class="form-group" style="margin-top:14px;">
            <label>主页首屏简介</label>
            <textarea name="lab.heroSubtitle">${esc(lab.heroSubtitle)}</textarea>
          </div>
          <div class="form-group" style="margin-top:14px;">
            <label>页脚版权声明</label>
            <input name="lab.copyright" type="text" value="${esc(lab.copyright)}" />
          </div>
        </div>

        <div class="form-card">
          <h2 class="form-card-title">二、微信公众号展示区（页脚）</h2>
          <div class="form-grid-2">
            <div class="form-group">
              <label>公众号名称</label>
              <input name="lab.wechat.accountName" type="text" value="${esc(lab.wechat.accountName)}" />
            </div>
            <div class="form-group">
              <label>公众号二维码图片</label>
              <div class="image-upload-row">
                <input name="lab.wechat.qrImage" id="wechatQrInput" type="text" value="${esc(lab.wechat.qrImage)}" placeholder="assets/images/wechat-qr.png" />
                <button class="btn btn-outline btn-sm" type="button" data-upload-for="wechatQrInput">上传图片</button>
              </div>
            </div>
          </div>
          <div class="form-group" style="margin-top:14px;">
            <label>公众号引导文案</label>
            <input name="lab.wechat.description" type="text" value="${esc(lab.wechat.description)}" />
          </div>
        </div>

        <div class="form-card">
          <h2 class="form-card-title">三、主页核心指标卡片（4 项）</h2>
          <div class="form-grid-2">
            ${home.metrics
              .map(
                (m, idx) => `
              <div style="padding:12px;border:1px solid var(--border-hairline);border-radius:6px;background:var(--bg-paper);">
                <div style="font-size:0.78rem;color:var(--ink-muted);margin-bottom:8px;">指标 #${idx + 1}</div>
                <div class="form-group" style="margin-bottom:8px;">
                  <label>数值</label>
                  <input name="metric.${idx}.value" type="text" value="${esc(m.value)}" />
                </div>
                <div class="form-group" style="margin-bottom:8px;">
                  <label>名称</label>
                  <input name="metric.${idx}.label" type="text" value="${esc(m.label)}" />
                </div>
                <div class="form-group">
                  <label>副说明</label>
                  <input name="metric.${idx}.note" type="text" value="${esc(m.note)}" />
                </div>
              </div>
            `
              )
              .join("")}
          </div>
        </div>

        <div class="form-card">
          <h2 class="form-card-title">四、主页底部合作号召</h2>
          <div class="form-group" style="margin-bottom:12px;">
            <label>标题</label>
            <input name="home.callout.title" type="text" value="${esc(home.callout.title)}" />
          </div>
          <div class="form-group">
            <label>说明文字</label>
            <textarea name="home.callout.description">${esc(home.callout.description)}</textarea>
          </div>
        </div>
      </form>
    `;

    const form = document.getElementById("labSettingsForm");
    form.addEventListener("input", (e) => {
      const name = e.target.name;
      const val = e.target.value;
      if (!name) return;

      if (name.startsWith("lab.wechat.")) {
        content.lab.wechat[name.replace("lab.wechat.", "")] = val;
      } else if (name.startsWith("lab.")) {
        content.lab[name.replace("lab.", "")] = val;
      } else if (name.startsWith("metric.")) {
        const [, idx, field] = name.split(".");
        content.home.metrics[Number(idx)][field] = val;
      } else if (name.startsWith("home.callout.")) {
        content.home.callout[name.replace("home.callout.", "")] = val;
      }
      setDirty(true);
    });
  }

  // --------------------------------------------------------------------------
  // 渲染：通用条目列表（增 / 改 / 删 / 排序）
  // --------------------------------------------------------------------------
  function renderListSection(sectionKey) {
    const cfg = SECTION_CONFIGS[sectionKey];
    const list = cfg.getList() || [];
    const kw = searchKeyword.trim().toLowerCase();

    const indexed = list
      .map((item, idx) => ({ item, idx }))
      .filter(({ item }) => {
        if (!kw) return true;
        return JSON.stringify(item).toLowerCase().includes(kw);
      });

    adminMain.innerHTML = `
      <div class="panel-header">
        <div>
          <h1 class="panel-title">${esc(cfg.title)}</h1>
          <p class="panel-desc">${esc(cfg.desc)}（共 ${list.length} 条）</p>
        </div>
        <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;">
          <input
            type="search"
            class="search-input"
            id="adminListSearch"
            placeholder="筛选当前栏目条目..."
            value="${esc(searchKeyword)}"
            style="min-width:200px;"
          />
          <button class="btn btn-primary btn-sm" id="addItemBtn" type="button">＋ 新增条目</button>
        </div>
      </div>

      ${
        indexed.length === 0
          ? `<div class="empty-state">当前没有匹配的条目，点击右上角「＋ 新增条目」即可添加。</div>`
          : `
        <div class="item-list">
          ${indexed
            .map(
              ({ item, idx }) => `
            <div class="admin-item-card">
              <div class="admin-item-info">
                <h3 class="admin-item-title">${esc(cfg.summaryTitle(item))}</h3>
                <div class="admin-item-meta">
                  ${cfg
                    .summaryMeta(item)
                    .map((m) => `<span class="tag">${esc(m)}</span>`)
                    .join("")}
                </div>
                <p class="admin-item-desc">${esc(cfg.summaryDesc(item))}</p>
              </div>
              <div class="admin-item-actions">
                <button class="btn btn-outline btn-sm" type="button" data-move-up="${idx}" ${idx === 0 ? "disabled" : ""} title="上移">↑</button>
                <button class="btn btn-outline btn-sm" type="button" data-move-down="${idx}" ${idx === list.length - 1 ? "disabled" : ""} title="下移">↓</button>
                <button class="btn btn-outline btn-sm" type="button" data-edit-idx="${idx}">编辑</button>
                <button class="btn btn-danger btn-sm" type="button" data-delete-idx="${idx}">删除</button>
              </div>
            </div>
          `
            )
            .join("")}
        </div>
      `
      }
    `;

    const searchInput = document.getElementById("adminListSearch");
    if (searchInput) {
      searchInput.addEventListener("input", (e) => {
        searchKeyword = e.target.value;
        const pos = e.target.selectionStart;
        renderListSection(sectionKey);
        const next = document.getElementById("adminListSearch");
        if (next) {
          next.focus();
          next.setSelectionRange(pos, pos);
        }
      });
    }

    document.getElementById("addItemBtn").addEventListener("click", () => {
      openItemEditor(sectionKey, -1);
    });
  }

  function renderCurrentSection() {
    updateSidebarCounts();
    document.querySelectorAll(".sidebar-item").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.section === currentSection);
    });

    if (currentSection === "lab") {
      renderLabSection();
    } else if (SECTION_CONFIGS[currentSection]) {
      renderListSection(currentSection);
    }
  }

  // --------------------------------------------------------------------------
  // 弹窗：新增 / 编辑单个条目
  // --------------------------------------------------------------------------
  function formatFieldValue(field, item) {
    const val = item ? item[field.key] : undefined;
    if (field.type === "tags") {
      return Array.isArray(val) ? val.join(", ") : "";
    }
    if (field.type === "lines") {
      return Array.isArray(val) ? val.join("\n") : "";
    }
    if (field.type === "faqs") {
      return Array.isArray(val) ? val.map((f) => `${f.q}｜${f.a}`).join("\n") : "";
    }
    if (val === undefined || val === null) {
      if (field.type === "select") return field.options[0] || "";
      if (field.type === "number") return new Date().getFullYear();
      return "";
    }
    return String(val);
  }

  function openItemEditor(sectionKey, editIdx) {
    const cfg = SECTION_CONFIGS[sectionKey];
    const list = cfg.getList() || [];
    const existing = editIdx >= 0 ? list[editIdx] : null;

    editorModalTitle.textContent = existing ? `编辑 · ${cfg.title}` : `新增 · ${cfg.title}`;

    const fieldsHtml = cfg.fields
      .map((field) => {
        const val = formatFieldValue(field, existing);
        const reqAttr = field.required ? "required" : "";
        const inputId = `field-${field.key}`;

        if (field.type === "select") {
          return `
            <div class="form-group">
              <label for="${inputId}">${esc(field.label)}</label>
              <select id="${inputId}" name="${esc(field.key)}" ${reqAttr}>
                ${field.options
                  .map((opt) => {
                    const label = (field.optionLabels && field.optionLabels[opt]) || opt;
                    return `<option value="${esc(opt)}" ${val === opt ? "selected" : ""}>${esc(label)}</option>`;
                  })
                  .join("")}
              </select>
            </div>
          `;
        }

        if (field.type === "textarea" || field.type === "lines" || field.type === "faqs") {
          return `
            <div class="form-group">
              <label for="${inputId}">${esc(field.label)}</label>
              <textarea id="${inputId}" name="${esc(field.key)}" placeholder="${esc(field.placeholder || "")}" ${reqAttr}>${esc(val)}</textarea>
            </div>
          `;
        }

        if (field.type === "image") {
          return `
            <div class="form-group">
              <label for="${inputId}">${esc(field.label)} <span class="field-hint">（可填路径或直接上传）</span></label>
              <div class="image-upload-row">
                <input id="${inputId}" name="${esc(field.key)}" type="text" value="${esc(val)}" placeholder="${esc(field.placeholder || "")}" />
                <button class="btn btn-outline btn-sm" type="button" data-upload-for="${inputId}">上传图片</button>
              </div>
            </div>
          `;
        }

        return `
          <div class="form-group">
            <label for="${inputId}">${esc(field.label)}</label>
            <input
              id="${inputId}"
              name="${esc(field.key)}"
              type="${field.type === "number" ? "number" : "text"}"
              value="${esc(val)}"
              placeholder="${esc(field.placeholder || "")}"
              ${reqAttr}
            />
          </div>
        `;
      })
      .join("");

    editorModalBody.innerHTML = `
      <form id="itemEditorForm" class="admin-form">
        ${fieldsHtml}
        <div class="modal-actions">
          <button class="btn btn-outline" type="button" id="cancelEditBtn">取消</button>
          <button class="btn btn-primary" type="submit">${existing ? "确认修改" : "确认新增"}</button>
        </div>
      </form>
    `;

    editorModal.classList.add("open");
    editorModal.setAttribute("aria-hidden", "false");

    document.getElementById("cancelEditBtn").addEventListener("click", closeEditorModal);

    document.getElementById("itemEditorForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const formData = new FormData(e.target);
      const nextItem = existing ? { ...existing } : {};

      // 自动生成 id（展览与平台需要 id）
      if (!existing && (sectionKey === "exhibitions" || sectionKey === "platforms")) {
        nextItem.id = `${sectionKey.slice(0, 4)}-${Date.now().toString(36)}`;
      }

      cfg.fields.forEach((field) => {
        const raw = String(formData.get(field.key) || "").trim();
        if (field.type === "tags") {
          nextItem[field.key] = raw
            ? raw
                .split(/[,，]/)
                .map((s) => s.trim())
                .filter(Boolean)
            : [];
        } else if (field.type === "lines") {
          const arr = raw
            ? raw
                .split(/\r?\n/)
                .map((s) => s.trim())
                .filter(Boolean)
            : [];
          if (sectionKey === "guide" && field.key === "bullets" && arr.length === 0) {
            delete nextItem.bullets;
          } else {
            nextItem[field.key] = arr;
          }
        } else if (field.type === "faqs") {
          const faqs = raw
            ? raw
                .split(/\r?\n/)
                .map((line) => line.trim())
                .filter(Boolean)
                .map((line) => {
                  const parts = line.split(/[｜|]/);
                  return { q: (parts[0] || "").trim(), a: (parts.slice(1).join("｜") || "").trim() };
                })
                .filter((f) => f.q)
            : [];
          if (faqs.length > 0) {
            nextItem.faqs = faqs;
          } else {
            delete nextItem.faqs;
          }
        } else if (field.type === "number") {
          nextItem[field.key] = Number(raw) || new Date().getFullYear();
        } else {
          nextItem[field.key] = raw;
        }
      });

      const updated = [...list];
      if (editIdx >= 0) {
        updated[editIdx] = nextItem;
        showToast("条目已修改（请记得点击顶部「保存更改到官网」）");
      } else {
        updated.unshift(nextItem);
        showToast("已新增条目（请记得点击顶部「保存更改到官网」）");
      }
      cfg.setList(updated);
      setDirty(true);
      closeEditorModal();
      renderCurrentSection();
    });
  }

  function closeEditorModal() {
    editorModal.classList.remove("open");
    editorModal.setAttribute("aria-hidden", "true");
    editorModalBody.innerHTML = "";
  }

  // --------------------------------------------------------------------------
  // 图片上传处理
  // --------------------------------------------------------------------------
  function triggerImageUpload(targetInputId) {
    if (!serverOnline) {
      showToast("当前为离线文件模式，请手动将图片放入 assets/images/ 并填写路径");
      return;
    }
    const picker = document.createElement("input");
    picker.type = "file";
    picker.accept = "image/png,image/jpeg,image/webp,image/gif,image/svg+xml";
    picker.addEventListener("change", () => {
      const file = picker.files && picker.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          const resp = await fetch("/api/upload", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${authToken}`
            },
            body: JSON.stringify({ filename: file.name, dataUrl: reader.result })
          });
          const data = await resp.json();
          if (!resp.ok || !data.ok) {
            showToast(data.error || "图片上传失败");
            return;
          }
          const targetInput = document.getElementById(targetInputId);
          if (targetInput) {
            targetInput.value = data.path;
            targetInput.dispatchEvent(new Event("input", { bubbles: true }));
          }
          showToast(`图片已上传至 ${data.path}`);
        } catch {
          showToast("图片上传请求失败");
        }
      };
      reader.readAsDataURL(file);
    });
    picker.click();
  }

  // --------------------------------------------------------------------------
  // 保存到服务器 / 离线导出
  // --------------------------------------------------------------------------
  async function saveAllChanges() {
    if (!serverOnline) {
      downloadBackup();
      setDirty(false);
      showToast("离线模式：已导出 site-content.js，替换本地 data/site-content.js 即可生效");
      return;
    }

    const saveBtn = document.getElementById("saveAllBtn");
    saveBtn.disabled = true;
    saveBtn.textContent = "保存中...";

    try {
      const resp = await fetch("/api/content", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`
        },
        body: JSON.stringify(content)
      });
      const data = await resp.json();
      if (resp.status === 401) {
        showToast("登录已失效，请重新登录");
        logout(true);
        return;
      }
      if (!resp.ok || !data.ok) {
        showToast(data.error || "保存失败");
        return;
      }
      setDirty(false);
      showToast(`已成功保存到 data/site-content.js（${data.savedAt}）`);
    } catch {
      showToast("无法连接本地服务器，已为您切换为导出备份");
      downloadBackup();
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = "保存更改到官网";
    }
  }

  // --------------------------------------------------------------------------
  // 登录与会话管理
  // --------------------------------------------------------------------------
  function enterDashboard(username) {
    currentUser = username;
    currentUserLabel.textContent = username;
    loginScreen.hidden = true;
    adminShell.hidden = false;
    setDirty(false);
    renderCurrentSection();
  }

  async function logout(skipApi = false) {
    if (!skipApi && serverOnline && authToken) {
      try {
        await fetch("/api/logout", {
          method: "POST",
          headers: { Authorization: `Bearer ${authToken}` }
        });
      } catch {
        // ignore
      }
    }
    authToken = "";
    currentUser = "";
    sessionStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(USER_KEY);
    adminShell.hidden = true;
    loginScreen.hidden = false;
    loginForm.reset();
    loginError.textContent = "";
  }

  async function checkServerAndSession() {
    if (window.location.protocol === "file:") {
      serverOnline = false;
      modeHint.textContent = "当前为离线文件打开模式：登录后可编辑并一键导出 site-content.js（推荐运行 node server.js 开启自动直存）。";
      return;
    }

    try {
      const healthResp = await fetch("/api/health", { cache: "no-store" });
      if (healthResp.ok) {
        serverOnline = true;
        modeHint.textContent = "已连接本地持久化服务：登录后修改条目可直接保存到官网文件。";

        if (authToken) {
          const sessResp = await fetch("/api/session", {
            headers: { Authorization: `Bearer ${authToken}` }
          });
          if (sessResp.ok) {
            const sessData = await sessResp.json();
            enterDashboard(sessData.username || currentUser || "admin");
          } else {
            sessionStorage.removeItem(TOKEN_KEY);
            authToken = "";
          }
        }
      }
    } catch {
      serverOnline = false;
      modeHint.textContent = "未检测到本地保存服务，将使用离线导出模式。";
    }
  }

  loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    loginError.textContent = "";
    const username = document.getElementById("loginUsername").value.trim();
    const password = document.getElementById("loginPassword").value;

    if (!serverOnline) {
      if (username === "admin" && password === "historylab2026") {
        enterDashboard(username);
        showToast("已进入离线编辑模式，修改后点击保存可导出 site-content.js");
      } else {
        loginError.textContent = "离线模式下默认账号为 admin / historylab2026";
      }
      return;
    }

    const submitBtn = document.getElementById("loginSubmitBtn");
    submitBtn.disabled = true;
    submitBtn.textContent = "验证中...";

    try {
      const resp = await fetch("/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password })
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok) {
        loginError.textContent = data.error || "账号或密码错误";
        return;
      }
      authToken = data.token;
      sessionStorage.setItem(TOKEN_KEY, authToken);
      sessionStorage.setItem(USER_KEY, data.username);
      enterDashboard(data.username);
      showToast("管理员登录成功");
    } catch {
      loginError.textContent = "无法连接服务器，请确认已运行 node server.js";
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = "登录管理后台";
    }
  });

  // --------------------------------------------------------------------------
  // 事件绑定
  // --------------------------------------------------------------------------
  document.querySelectorAll(".sidebar-item").forEach((btn) => {
    btn.addEventListener("click", () => {
      currentSection = btn.dataset.section;
      searchKeyword = "";
      renderCurrentSection();
    });
  });

  document.getElementById("saveAllBtn").addEventListener("click", saveAllChanges);
  document.getElementById("exportJsBtn").addEventListener("click", downloadBackup);
  document.getElementById("logoutBtn").addEventListener("click", () => logout(false));

  editorModalClose.addEventListener("click", closeEditorModal);
  editorModal.addEventListener("click", (e) => {
    if (e.target === editorModal) closeEditorModal();
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeEditorModal();
  });

  // 委托：编辑、删除、排序、上传图片
  document.addEventListener("click", (e) => {
    const uploadBtn = e.target.closest("[data-upload-for]");
    if (uploadBtn) {
      triggerImageUpload(uploadBtn.dataset.uploadFor);
      return;
    }

    const editBtn = e.target.closest("[data-edit-idx]");
    if (editBtn) {
      openItemEditor(currentSection, Number(editBtn.dataset.editIdx));
      return;
    }

    const delBtn = e.target.closest("[data-delete-idx]");
    if (delBtn) {
      const idx = Number(delBtn.dataset.deleteIdx);
      const cfg = SECTION_CONFIGS[currentSection];
      const list = [...cfg.getList()];
      const title = cfg.summaryTitle(list[idx]);
      if (window.confirm(`确定要删除「${title}」吗？删除后需点击右上角「保存更改到官网」生效。`)) {
        list.splice(idx, 1);
        cfg.setList(list);
        setDirty(true);
        renderCurrentSection();
        showToast("已删除该条目");
      }
      return;
    }

    const upBtn = e.target.closest("[data-move-up]");
    if (upBtn) {
      const idx = Number(upBtn.dataset.moveUp);
      const cfg = SECTION_CONFIGS[currentSection];
      const list = [...cfg.getList()];
      if (idx > 0) {
        [list[idx - 1], list[idx]] = [list[idx], list[idx - 1]];
        cfg.setList(list);
        setDirty(true);
        renderCurrentSection();
      }
      return;
    }

    const downBtn = e.target.closest("[data-move-down]");
    if (downBtn) {
      const idx = Number(downBtn.dataset.moveDown);
      const cfg = SECTION_CONFIGS[currentSection];
      const list = [...cfg.getList()];
      if (idx < list.length - 1) {
        [list[idx + 1], list[idx]] = [list[idx], list[idx + 1]];
        cfg.setList(list);
        setDirty(true);
        renderCurrentSection();
      }
    }
  });

  // 离开前提示未保存更改
  window.addEventListener("beforeunload", (e) => {
    if (isDirty && !adminShell.hidden) {
      e.preventDefault();
      e.returnValue = "";
    }
  });

  // 启动检测
  checkServerAndSession();
})();
