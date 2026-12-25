/* =========================================================
   蓄电池热榜 · 前端渲染
   ========================================================= */
(function () {
  "use strict";

  const D = window.BATTERY_NEWS;
  if (!D) return;

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  /* ---------- helpers ---------- */
  const BADGE_COLORS = [
    "#dd5a2a", "#0f9d76", "#2f6bd8", "#7a5cd6", "#2b8a8a",
    "#b4802a", "#4a7a2f", "#a8456b", "#465a8a", "#8a5a2f",
  ];
  function hashCode(str) {
    let h = 0;
    for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) & 0xffffffff;
    return Math.abs(h);
  }
  function badge(name) {
    const color = BADGE_COLORS[hashCode(name) % BADGE_COLORS.length];
    const ch = name.replace(/[^\u4e00-\u9fa5A-Za-z0-9]/g, "").slice(0, 1) || "·";
    return `<span class="src-badge" style="background:${color}">${ch}</span>`;
  }
  function esc(s = "") {
    return String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  }
  function num(n) {
    return Number(n).toLocaleString("en-US");
  }
  function sparkPath(seedStr) {
    let s = hashCode(seedStr);
    const pts = [];
    const n = 24;
    for (let i = 0; i < n; i++) {
      s = (s * 1103515245 + 12345) & 0x7fffffff;
      const r = (s % 1000) / 1000;
      pts.push(0.18 + r * 0.55 + i / n * 0.22);
    }
    return pts.map((v, i) => `${(i / (n - 1)) * 100},${100 - v * 100}`).join(" ");
  }
  function spark(seedStr) {
    const pts = sparkPath(seedStr);
    return `<svg class="spark" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      <defs><linearGradient id="g${hashCode(seedStr)}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="var(--hot)" stop-opacity=".22"/>
        <stop offset="100%" stop-color="var(--hot)" stop-opacity="0"/>
      </linearGradient></defs>
      <polyline points="${pts}" fill="none" stroke="var(--hot)" stroke-width="1.4" stroke-opacity=".55" vector-effect="non-scaling-stroke"/>
      <polygon points="${pts} 100,100 0,100" fill="url(#g${hashCode(seedStr)})"/>
    </svg>`;
  }

  /* ---------- 收藏（只存本机） ---------- */
  const FAV_KEY = "batteryhot-fav";
  function favList() {
    try {
      const a = JSON.parse(localStorage.getItem(FAV_KEY) || "[]");
      return Array.isArray(a) ? a : [];
    } catch (e) {
      return [];
    }
  }
  function favSave(a) {
    try {
      localStorage.setItem(FAV_KEY, JSON.stringify(a));
    } catch (e) {}
  }
  function isFav(id) {
    return favList().some((x) => x.item && x.item.id === id);
  }
  function starHTML(id) {
    const on = isFav(id);
    return `<button class="fav-btn${on ? " is-on" : ""}" data-fav="${esc(id)}" type="button" title="${on ? "取消收藏" : "收藏"}" aria-label="收藏">${on ? "★" : "☆"}</button>`;
  }
  function slimItem(item) {
    return {
      id: item.id,
      title: item.title,
      kicker: item.kicker || item.category || "",
      summary: item.summary || "",
      points: item.points || [],
      heat: item.heat || "",
      time: item.time || "",
      tags: item.tags || [],
      sources: item.sources || [],
      why: item.why || "",
      score: item.score,
      basis: item.basis || "",
      importance: item.importance || "",
      caveats: item.caveats || [],
    };
  }
  function toggleFav(item) {
    const a = favList();
    const i = a.findIndex((x) => x.item && x.item.id === item.id);
    if (i >= 0) a.splice(i, 1);
    else a.unshift({ ts: Date.now(), item: slimItem(item) });
    favSave(a);
    $$(".fav-btn").forEach((b) => {
      if (b.dataset.fav !== item.id) return;
      const on = isFav(item.id);
      b.classList.toggle("is-on", on);
      b.textContent = on ? "★" : "☆";
      b.title = on ? "取消收藏" : "收藏";
    });
    const sec = $("#mine");
    if (sec && sec.classList.contains("is-visible")) renderMine();
    return i < 0;
  }

  /* ---------- header / meta ---------- */
  $("#issueLine").textContent = `${D.issue} · ${D.dateCN} ${D.weekday}`;
  $("#headline").textContent = D.headline;
  $("#lead").textContent = D.lead;
  $("#stats").innerHTML = D.stats
    .map((s) => `<div class="stat"><div class="n">${esc(s.n)}</div><div class="l">${esc(s.l)}</div></div>`)
    .join("");
  $("#hotDate").textContent = `${D.dateCN} ${D.weekday}`;
  $("#footIssue").textContent = `${D.issue} · ${D.dateCN}`;
  document.title = `蓄电池热榜 · ${D.issue} | ${D.dateCN}`;

  /* ticker */
  const ticker = $("#ticker");
  if (!D.prices || !D.prices.length) {
    ticker.parentElement.style.display = "none";
  } else {
    ticker.innerHTML = D.prices
      .map(
        (p) => `<span class="tick">${esc(p.name)} <span class="v">${esc(p.value)}<em style="font-style:normal;font-size:10px"> ${esc(p.unit)}</em></span>
        <span class="${p.dir === "up" ? "up" : "down"}">${p.dir === "up" ? "▲" : "▼"} ${esc(p.chg)}</span></span>`
      )
      .join("");
  }

  /* ---------- 精选 ---------- */
  const [feat, ...rest] = D.picked;

  function renderFeature(p) {
    const src = (p.sources || [])
      .map((s) => `<span class="src">${badge(s.name)}${esc(s.name)}</span>`)
      .join("");
    const hasScore = typeof p.score === "number";
    return `<article class="feature" data-id="${esc(p.id)}">
      <div class="feature-main">
        <div class="feature-badge">${esc(p.kicker || "精选")}</div>
        <h2>${esc(p.title)}</h2>
        <p class="feature-sum">${esc(p.summary)}</p>
        ${hasScore ? `<p class="feature-why ai-basis"><b>评分依据</b>　${esc(p.basis || p.importance || "由 AI 按行业重要程度、信息量给出")}</p>` : ""}
        <p class="feature-why"><b>多源情况</b>　${esc(p.why)}</p>
        <div class="meta-row">
          ${(p.tags || []).map((t) => `<span class="chip tag">#${esc(t)}</span>`).join("")}
          <span class="chip">${esc(p.time)}</span>
          ${starHTML(p.id)}
        </div>
      </div>
      <div class="feature-side">
        ${
          hasScore
            ? `<div class="heat-block">
          <span class="heat-label">AI 评分 · 满分 100</span>
          <span class="heat-num score-num">${esc(p.score)}<small>分</small></span>
          <span class="heat-sub">行业重要程度 45 + 信息量 45 + 信源 10</span>
        </div>`
            : `<div class="heat-block">
          <span class="heat-label">独立信源报道数</span>
          <span class="heat-num">${esc(p.heat)}<small>源</small></span>
        </div>`
        }
        ${spark(p.id + p.title)}
        <div class="side-meta">
          <span>信源 <em>${esc((p.sources || []).map((s) => s.name).join(" / "))}</em></span>
          <span>标签 <em>${esc((p.tags || []).join(" · "))}</em></span>
        </div>
        <div class="meta-row">${src}</div>
      </div>
    </article>`;
  }

  function renderCard(p) {
    return `<article class="card" data-id="${esc(p.id)}">
      <div class="card-top">
        <span class="card-tag">${esc(p.kicker || "精选")}</span>
        <span class="card-heat">
          <svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true"><path d="M12 3c2.6 3.2 1.4 5 1.4 6.2 0 1-.6 1.6-1.3 1.6-1 0-1.5-.8-1.4-2.1C9.2 10 8 11.4 8 13.4A4 4 0 0 0 16 13.4C16 9.6 13.6 6.2 12 3z" fill="currentColor" opacity=".9"/><path d="M12 13.2v5" stroke="currentColor" stroke-width="1.5"/></svg>
          ${esc(p.heat)} 源
        </span>
        ${starHTML(p.id)}
      </div>
      <h3>${esc(p.title)}</h3>
      ${p.summary && p.summary !== "点击查看原文与报道来源。" ? `<p class="card-sum">${esc(p.summary)}</p>` : ""}
      <div class="card-foot">
        <div class="src-list">${(p.sources || []).map((s) => `<span class="src">${badge(s.name)}${esc(s.name)}</span>`).join("")}</div>
        <span class="time">${esc(p.time)}</span>
      </div>
    </article>`;
  }

  $("#pickedBody").innerHTML =
    (feat ? renderFeature(feat) : "") + `<div class="grid">${rest.map(renderCard).join("")}</div>`;

  /* ---------- 热点榜 ---------- */
  function trendMark(t) {
    if (t === "up") return `<span class="trend up">▲ 上升</span>`;
    if (t === "down") return `<span class="trend down">▼ 回落</span>`;
    return `<span class="trend">— 持平</span>`;
  }
  $("#hotList").innerHTML = D.hot
    .map((h) => {
      const hid = h.id || "h" + h.rank;
      const srcs = (h.sources || [])
        .map((s) => `<span class="src">${badge(s.name)}${esc(s.name)}</span>`)
        .join("");
      return `<div class="hot-item" data-id="${esc(hid)}">
        <div class="rank">${String(h.rank).padStart(2, "0")}</div>
        <div class="hot-body">
          <h3 class="hot-title">${esc(h.title)}${h.isNew ? '<span class="new">NEW</span>' : ""}</h3>
          <div class="hot-meta">
            <span class="chip tag">${esc(h.category)}</span>
            <span>${esc(h.time)}</span>
            ${srcs}
          </div>
        </div>
        <div class="hot-right">
          <span class="hot-heat">
            <svg viewBox="0 0 24 24" width="11" height="11" aria-hidden="true"><path d="M12 3c2.6 3.2 1.4 5 1.4 6.2 0 1-.6 1.6-1.3 1.6-1 0-1.5-.8-1.4-2.1C9.2 10 8 11.4 8 13.4A4 4 0 0 0 16 13.4C16 9.6 13.6 6.2 12 3z" fill="currentColor" opacity=".9"/></svg>
            ${h.heat} 源
          </span>
          ${trendMark(h.trend)}
          ${starHTML(hid)}
        </div>
      </div>`;
    })
    .join("");

  /* ---------- 时间线：今天抓到的全部消息，按原文发布时间倒序 ---------- */
  const TL = window.BATTERY_TIMELINE || { updated: "", items: [] };
  const TL_ITEMS = (TL.items || []).slice().sort((a, b) => ((a.t || "") < (b.t || "") ? 1 : -1));
  const TL_MAP = {};
  TL_ITEMS.forEach((x) => (TL_MAP[x.id] = x));
  const TL_WD = "日一二三四五六";
  const TL_PAGE = 4;
  let tlPages = 0;
  let tlGroups = [];

  function tlToItem(x) {
    return {
      id: x.id, title: x.title, kicker: x.cat || "动态", summary: "", points: [],
      heat: x.heat || 1, time: (x.t || "").slice(5), tags: x.cat ? [x.cat] : [],
      sources: (x.srcs || []).map(([name, url]) => ({ name, url })), score: x.score,
    };
  }

  function tlItemHTML(x) {
    const time = (x.t || "").slice(11, 16);
    const srcs = (x.srcs || [])
      .map(([n, u]) => `<a class="tl-src" href="${esc(u)}" target="_blank" rel="noopener">${esc(n)}</a>`)
      .join("");
    const score = typeof x.score === "number"
      ? `<span class="tl-score ${x.score >= 75 ? "is-high" : x.score >= 55 ? "is-mid" : "is-low"}">AI ${x.score}</span>`
      : "";
    return `<article class="tl-item" data-id="${esc(x.id)}">
      <div class="tl-time">${esc(time || "·")}</div>
      <div class="tl-body">
        <h3 class="tl-title">${esc(x.title)}</h3>
        <div class="tl-meta">
          <span class="tl-cat">${esc(x.cat || "动态")}</span>
          ${score}
          ${x.heat > 1 ? `<span class="tl-heat">${x.heat} 源</span>` : ""}
          <span class="tl-srcs">${srcs}</span>
        </div>
      </div>
    </article>`;
  }

  function tlDayHTML(day, list) {
    const p = day.split("-").map(Number);
    const ok = p.length === 3 && p[0];
    const wd = ok ? "周" + TL_WD[new Date(Date.UTC(p[0], p[1] - 1, p[2])).getUTCDay()] : "";
    const label = ok ? `${p[0]}年${p[1]}月${p[2]}日` : day;
    return `<section class="tl-day" data-day="${esc(day)}">
      <div class="tl-dayhead"><b>${esc(label)}</b>${wd ? `<span class="tl-wd">${wd}</span>` : ""}<em class="tl-count">${list.length} 条</em></div>
      <div class="tl-list">${list.map(tlItemHTML).join("")}</div>
    </section>`;
  }

  function appendTlDays() {
    const body = $("#timelineBody");
    if (!body) return;
    const more = $(".tl-more", body);
    if (more) more.remove();
    const chunk = tlGroups.slice(tlPages * TL_PAGE, (tlPages + 1) * TL_PAGE);
    body.insertAdjacentHTML("beforeend", chunk.map(([d, l]) => tlDayHTML(d, l)).join(""));
    tlPages++;
    const left = tlGroups.length - tlPages * TL_PAGE;
    if (left > 0) {
      body.insertAdjacentHTML("beforeend", `<button class="tl-more" type="button">加载更早的 ${left} 天 ▾</button>`);
    }
  }

  function renderTimeline() {
    const body = $("#timelineBody");
    if (!body) return;
    const cnt = $("#tlCount");
    if (cnt) cnt.textContent = TL_ITEMS.length;
    const up = $("#tlUpdated");
    if (up) up.textContent = TL.updated || "—";
    if (!TL_ITEMS.length) {
      body.innerHTML = `<p class="tl-empty">时间线数据会在下一次更新后生成，请明天再来看。</p>`;
      return;
    }
    const byDay = new Map();
    TL_ITEMS.forEach((x) => {
      const day = (x.t || "").slice(0, 10) || "未知日期";
      if (!byDay.has(day)) byDay.set(day, []);
      byDay.get(day).push(x);
    });
    tlGroups = Array.from(byDay.entries());
    tlPages = 0;
    body.innerHTML = "";
    appendTlDays();
  }
  renderTimeline();
  const tlBodyEl = $("#timelineBody");
  if (tlBodyEl) {
    tlBodyEl.addEventListener("click", (e) => {
      if (e.target.closest(".tl-more")) appendTlDays();
    });
  }

  /* ---------- 侧栏 ---------- */
  const maxCat = Math.max(...D.categories.map((c) => c.count));
  const pricePanel = D.prices && D.prices.length
    ? `<div class="panel">
        <h4>价格快照</h4>
        <div class="price-list">
          ${D.prices
            .map(
              (p) => `<div class="price-row">
              <span class="name">${esc(p.name)}</span>
              <span class="val">${esc(p.value)}<em>${esc(p.unit)}</em><span class="chg ${p.dir}">${esc(p.chg)}</span></span>
            </div>`
            )
            .join("")}
        </div>
      </div>`
    : "";
  const srcNames = (D.picked || []).concat(D.hot || []).flatMap((x) => (x.sources || []).map((s) => s.name));
  const srcCount = new Set(srcNames).size;
  $("#rail").innerHTML = `
    <div class="panel">
      <h4>分类分布</h4>
      <div class="bars">
        ${D.categories
          .map(
            (c) => `<div class="bar-row">
            <span>${esc(c.name)}</span>
            <span class="bar-track"><span class="bar-fill" data-w="${Math.round((c.count / maxCat) * 100)}"></span></span>
            <span class="cnt">${c.count}</span>
          </div>`
          )
          .join("")}
      </div>
    </div>
    ${pricePanel}
    <div class="panel">
      <h4>榜单说明</h4>
      <p class="note">
        <b>排序看 AI 评分（满分 100）</b>：对行业的重要程度 45 + 信息量 45 + 信源 10。信源只占小头、本聚合信源本就不多，
        同一条被多家报道只加少量分；纯标题党、厂商通稿、旧闻重发压在 40 分以下。独立信源数保留在卡片上，仅作同分参考与核对提示。
        精选头条的折线是近 7 日 AI 评分变化，只有 70 分以上、且历史评分够两天才画。
        本期覆盖 ${srcCount || D.stats[1].n} 个信源：中国电池工业协会、北极星储能网、中国储能网、OFweek 锂电网、电池网、广东电池、电池中国、科学电池网（后 3 个为微信公众号，经微信读书 RSS 聚合）。
        每一条都保留原文链接，可逐条核对。
      </p>
    </div>
  `;
  requestAnimationFrame(() => {
    $$(".bar-fill").forEach((b) => (b.style.width = b.dataset.w + "%"));
  });

  /* ---------- 日报 ---------- */
  const DAILY_CACHE = (window.BATTERY_DAILY = window.BATTERY_DAILY || {});
  let currentKey = null;
  function sectionHTML(s, i) {
    const strip = s.points
      ? `<div class="data-strip">${s.points
          .map(
            (p) => `<div class="data-cell">
            <div class="k">${esc(p.k)}</div>
            <div class="v ${esc(p.tone || "")}">${p.v}</div>
            <div class="s">${esc(p.s || "")}</div>
          </div>`
          )
          .join("")}</div>`
      : "";
    return `<section class="daily-section">
      <div class="sec-title"><span class="sec-no">${esc(s.no || String(i + 1).padStart(2, "0"))}</span><h3>${esc(s.title)}</h3></div>
      ${strip}
      ${(s.paras || []).map((p) => `<p>${p}</p>`).join("")}
      ${s.judge ? `<div class="judge">${s.judge}</div>` : ""}
    </section>`;
  }
  function tableHTML(t) {
    return `<table class="data">
      <caption>${esc(t.caption)}</caption>
      <thead><tr>${t.head.map((h, i) => `<th${i > 0 ? ' style="text-align:right"' : ""}>${esc(h)}</th>`).join("")}</tr></thead>
      <tbody>${t.rows
        .map(
          (r) =>
            `<tr>${r
              .map((c, i) => `<td${i > 0 ? ' class="num"' : ""} style="${i > 0 ? "text-align:right" : ""}">${c}</td>`)
              .join("")}</tr>`
        )
        .join("")}</tbody>
    </table>`;
  }

  const TODAY_VIEW = {
    key: D.date, type: "day",
    label: `${D.dateCN} ${D.weekday}`,
    dateCN: D.dateCN, weekday: D.weekday, issue: D.issue, updatedAt: D.updatedAt,
    stats: D.stats, categories: D.categories, daily: D.daily,
  };
  if (!DAILY_CACHE[D.date]) DAILY_CACHE[D.date] = TODAY_VIEW;

  function dailyView(o) {
    const d = o.daily || {};
    const archived = o.key !== D.date;
    const secs = d.sections || [];
    const tables = d.tables || [];
    return `
    <div class="daily-toolbar">
      <span class="dt-label">${archived ? "正在查看往期" : "最新一期"}</span>
      ${archived ? `<button class="dt-back" type="button">返回最新</button>` : ""}
    </div>
    <header class="daily-head">
      <div class="daily-kicker">${esc(o.issue || "")}${o.dateCN ? " · " + esc(o.dateCN) : ""}${o.weekday ? " " + esc(o.weekday) : ""}</div>
      <h1>${esc(d.title || "储能与电池行业日报")}</h1>
      <p class="daily-dek">${esc(d.dek || "")}</p>
      <div class="daily-sign">
        ${(o.categories || []).map((c) => `<span class="chip tag">${esc(c.name)} ${c.count}</span>`).join("")}
        ${o.updatedAt ? `<span>生成 ${esc(o.updatedAt)}</span>` : ""}
      </div>
    </header>
    ${secs.map(sectionHTML).join("")}
    ${
      tables.length
        ? `<div class="daily-section">
        <div class="sec-title"><span class="sec-no">${String(secs.length + 1).padStart(2, "0")}</span><h3>数据附录</h3></div>
        ${tables.map(tableHTML).join("")}
        <p class="note" style="margin-top:12px">
          注：以上数字由标题自动抽取，可能与正文口径存在差异，引用前请点开原文核对。
        </p>
      </div>`
        : ""
    }
    <div class="end-mark">${esc(d.end || "")}</div>`;
  }

  function archGroup(title, list) {
    if (!list.length) return "";
    return `<div class="panel arch-group">
      <h4>${title}</h4>
      <div class="arch-list">${list
        .map(
          (x) =>
            `<button class="arch-item${x.key === currentKey ? " is-active" : ""}" type="button" data-key="${esc(x.key)}">
              <span class="arch-label">${esc(x.label)}</span>
              <span class="arch-kind">${x.type === "month" ? "月报" : x.type === "year" ? "年报" : ""}</span>
            </button>`
        )
        .join("")}</div>
    </div>`;
  }

  /* ---------- 往期日报：收起/展开 + 按年月、日期筛选 ---------- */
  const ARCH_DAYS = (D.archive || []).filter((x) => x.type === "day");
  const ARCH_PREVIEW = 6;
  let archOpen = false;
  let archMonth = "all";
  let archDate = "";
  let archTip = "";

  function archMonthsOf(days) {
    const m = new Map();
    days.forEach((d) => {
      const k = d.key.slice(0, 7);
      m.set(k, (m.get(k) || 0) + 1);
    });
    return Array.from(m.entries()).sort((a, b) => (a[0] < b[0] ? 1 : -1));
  }

  function archDaysHTML() {
    const months = archMonthsOf(ARCH_DAYS);
    let list = ARCH_DAYS;
    if (archMonth !== "all") list = list.filter((x) => x.key.slice(0, 7) === archMonth);
    if (archDate) list = list.filter((x) => x.key === archDate);
    const shown = archOpen ? list : list.slice(0, ARCH_PREVIEW);
    const filtered = archMonth !== "all" || !!archDate;
    const minKey = ARCH_DAYS.length ? ARCH_DAYS[ARCH_DAYS.length - 1].key : "";
    const maxKey = ARCH_DAYS.length ? ARCH_DAYS[0].key : "";
    return `<div class="panel arch-group arch-days" id="archDays">
      <div class="arch-head">
        <h4>往期日报 <span class="arch-count">${ARCH_DAYS.length}</span></h4>
        ${
          ARCH_DAYS.length > ARCH_PREVIEW
            ? `<button class="arch-toggle" type="button" aria-expanded="${archOpen}">${archOpen ? "收起 ▴" : `展开全部 ${ARCH_DAYS.length} 篇 ▾`}</button>`
            : ""
        }
      </div>
      <div class="arch-filter">
        <select class="arch-month" aria-label="按年月筛选">
          <option value="all"${archMonth === "all" ? " selected" : ""}>全部年月</option>
          ${months
            .map(
              ([k, n]) =>
                `<option value="${esc(k)}"${archMonth === k ? " selected" : ""}>${esc(k.slice(0, 4))}年${Number(k.slice(5, 7))}月（${n}篇）</option>`
            )
            .join("")}
        </select>
        <input class="arch-date" type="date" value="${esc(archDate)}" min="${esc(minKey)}" max="${esc(maxKey)}" aria-label="按具体日期筛选" />
      </div>
      ${
        filtered
          ? `<div class="arch-filter-note">筛选到 ${list.length} 篇${archDate ? " · " + esc(archDate) : ""}${archDate ? ' <button class="arch-clear" type="button">清除筛选</button>' : ""}</div>`
          : ""
      }
      <div class="arch-list">${
        shown.length
          ? shown
              .map(
                (x) =>
                  `<button class="arch-item${x.key === currentKey ? " is-active" : ""}" type="button" data-key="${esc(x.key)}">
                    <span class="arch-label">${esc(x.label)}</span>
                  </button>`
              )
              .join("")
          : `<p class="arch-none">这个条件下没有匹配的日报。</p>`
      }</div>
      ${!archOpen && list.length > ARCH_PREVIEW ? `<button class="arch-more" type="button">展开剩余 ${list.length - ARCH_PREVIEW} 篇 ▾</button>` : ""}
      ${archTip ? `<p class="arch-tip">${esc(archTip)}</p>` : ""}
    </div>`;
  }

  function renderArchDays() {
    const el = $("#archDays");
    if (el) el.outerHTML = archDaysHTML();
  }

  function renderRail() {
    const a = D.archive || [];
    const months = a.filter((x) => x.type === "month");
    const years = a.filter((x) => x.type === "year");
    $("#archiveRail").innerHTML = `
      <div class="panel arch-intro">
        <h4>期次导航</h4>
        <p class="note">日报每天一期；月报、年报由历史快照自动汇总，可以回看整段时间里反复出现的主线。</p>
      </div>
      ${archDaysHTML()}
      ${archGroup("月度汇总", months)}
      ${archGroup("年度汇总", years)}
    `;
  }

  function loadArchive(key) {
    if (DAILY_CACHE[key]) return Promise.resolve(DAILY_CACHE[key]);
    return new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = `data/daily/${key}.js`;
      s.onload = () => (DAILY_CACHE[key] ? resolve(DAILY_CACHE[key]) : reject(new Error("empty")));
      s.onerror = () => reject(new Error("load"));
      document.head.appendChild(s);
    });
  }

  function renderDaily(obj, key) {
    currentKey = key || obj.key;
    $("#dailyBody").innerHTML = dailyView(obj);
    $$(".arch-item").forEach((b) => b.classList.toggle("is-active", b.dataset.key === currentKey));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  renderRail();
  renderDaily(TODAY_VIEW, D.date);

  function openArchive(key, btn) {
    if (!key || key === currentKey) return;
    archTip = "";
    if (btn) btn.classList.add("is-loading");
    loadArchive(key)
      .then((obj) => {
        if (btn) btn.classList.remove("is-loading");
        renderDaily(obj, key);
      })
      .catch(() => {
        if (btn) {
          btn.classList.remove("is-loading");
          btn.classList.add("is-error");
        }
        archTip = "该期数据读取失败，可能尚未生成该期文件，可先看最新一期。";
        renderArchDays();
      });
  }

  $("#archiveRail").addEventListener("click", (e) => {
    if (e.target.closest(".arch-toggle") || e.target.closest(".arch-more")) {
      archOpen = !archOpen;
      renderArchDays();
      return;
    }
    if (e.target.closest(".arch-clear")) {
      archMonth = "all";
      archDate = "";
      archTip = "";
      renderArchDays();
      return;
    }
    const btn = e.target.closest(".arch-item");
    if (btn) openArchive(btn.dataset.key, btn);
  });

  $("#archiveRail").addEventListener("change", (e) => {
    if (e.target.classList.contains("arch-month")) {
      archMonth = e.target.value || "all";
      archDate = "";
      archTip = "";
      renderArchDays();
      return;
    }
    if (e.target.classList.contains("arch-date")) {
      const v = e.target.value || "";
      archTip = "";
      if (!v) {
        archDate = "";
        archMonth = "all";
        renderArchDays();
        return;
      }
      if (!ARCH_DAYS.some((x) => x.key === v)) {
        archTip = "这一天没有日报，换一天试试。";
        renderArchDays();
        return;
      }
      archDate = v;
      archMonth = v.slice(0, 7);
      renderArchDays();
      openArchive(v, $(".arch-item[data-key=\"" + v + "\"]"));
    }
  });

  $("#dailyBody").addEventListener("click", (e) => {
    if (e.target.closest(".dt-back")) renderDaily(TODAY_VIEW, D.date);
  });

  /* ---------- 我的收藏 ---------- */
  function renderMine() {
    const body = $("#mineBody");
    if (!body) return;
    const a = favList();
    if (!a.length) {
      body.innerHTML = `<p class="mine-empty">还没有收藏。点任意卡片右上角的 ☆ 就会存到这里；只保存在本机，不上传服务器。</p>`;
      return;
    }
    body.innerHTML =
      `<div class="mine-count">已收藏 ${a.length} 条</div>` +
      a
        .map(({ ts, item }) => {
          const d = new Date(ts || 0);
          const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
          return `<article class="mine-item" data-id="${esc(item.id)}">
            <div class="mine-main">
              <div class="meta-row">
                ${item.kicker ? `<span class="chip tag">${esc(item.kicker)}</span>` : ""}
                ${item.time ? `<span class="chip">${esc(item.time)}</span>` : ""}
                <span class="chip">收藏于 ${day}</span>
              </div>
              <h3>${esc(item.title)}</h3>
              ${item.summary ? `<p>${esc(item.summary)}</p>` : ""}
            </div>
            <button class="mine-del" data-del="${esc(item.id)}" type="button">移除</button>
          </article>`;
        })
        .join("");
  }

  /* ---------- tabs ---------- */
  const tabs = $$(".tab");
  const sections = $$(".section");
  function activate(target, push = true) {
    tabs.forEach((t) => t.classList.toggle("is-active", t.dataset.target === target));
    sections.forEach((s) => s.classList.toggle("is-visible", s.id === target));
    if (target === "mine") renderMine();
    if (push && location.hash !== "#" + target) history.replaceState(null, "", "#" + target);
    window.scrollTo({ top: 0, behavior: "instant" in window ? "instant" : "auto" });
  }
  tabs.forEach((t) => t.addEventListener("click", () => activate(t.dataset.target)));
  if (location.hash) {
    const target = location.hash.slice(1);
    if (["picked", "hot", "timeline", "daily", "mine"].includes(target)) activate(target, false);
  }

  /* ---------- drawer ---------- */
  const drawer = $("#drawer");
  const backdrop = $("#backdrop");
  let lastFocus = null;

  function resolveItem(id) {
    if (!id) return null;
    const p = (D.picked || []).find((x) => x.id === id);
    if (p) return p;
    const h = (D.hot || []).find((x) => x.id === id || "h" + x.rank === id);
    if (h) return { ...h, id: h.id || "h" + h.rank, kicker: h.category, tags: [h.category] };
    if (TL_MAP[id]) return tlToItem(TL_MAP[id]);
    const f = favList().find((x) => x.item && x.item.id === id);
    return f ? f.item : null;
  }

  function openDrawerItem(item) {
    if (!item) return;
    const srcLinks = (item.sources || [])
      .map(
        (s) => `<a class="src-link" href="${esc(s.url)}" target="_blank" rel="noopener">
          ${badge(s.name)}<span>${esc(s.name)} · 阅读原文</span><span class="arrow">↗</span></a>`
      )
      .join("");
    $("#drawerBody").innerHTML = `
      <div class="meta-row">
        <span class="chip hot">${esc(item.kicker || "精选")}</span>
        ${item.heat ? `<span class="chip">${esc(String(item.heat))} 源报道</span>` : ""}
        <span class="chip">${esc(item.time || "")}</span>
        ${starHTML(item.id)}
      </div>
      <h2>${esc(item.title)}</h2>
      <div class="d-sec">
        <div class="d-label">摘要 <span class="d-note">自动提炼</span></div>
        ${item.summary
          ? `<p>${esc(item.summary)}</p>`
          : `<p class="d-empty">这一条只抓到标题，正文里没有可提炼的段落，请直接看下方原文。</p>`}
      </div>
      ${
        (item.points || []).length
          ? `<div class="d-sec">
        <div class="d-label">关键信息</div>
        <ul class="d-points">${item.points.map((p) => `<li>${esc(p)}</li>`).join("")}</ul>
      </div>`
          : ""
      }
      ${item.why ? `<div class="d-sec"><div class="d-label">多源情况</div><p class="d-why">${esc(item.why)}</p></div>` : ""}
      <div class="d-sec">
        <div class="d-label">信息来源</div>
        <div class="src-list">${srcLinks}</div>
      </div>
      <div class="d-foot">内容为公开信息整理，AI 评分与信源数（独立报道机构数）仅供行业信息参考，不构成投资建议。</div>
    `;
    drawer.hidden = false;
    backdrop.hidden = false;
    document.body.style.overflow = "hidden";
    lastFocus = document.activeElement;
    $("#drawerClose").focus();
  }

  function openDrawer(id) {
    openDrawerItem(resolveItem(id));
  }
  function closeDrawer() {
    drawer.hidden = true;
    backdrop.hidden = true;
    document.body.style.overflow = "";
    if (lastFocus) lastFocus.focus();
  }

  document.addEventListener("click", (e) => {
    const fav = e.target.closest(".fav-btn");
    if (fav) {
      e.preventDefault();
      e.stopPropagation();
      const item = resolveItem(fav.dataset.fav);
      if (item) toggleFav(item);
      return;
    }
    const del = e.target.closest(".mine-del");
    if (del) {
      e.preventDefault();
      e.stopPropagation();
      const id = del.dataset.del;
      favSave(favList().filter((x) => x.item && x.item.id !== id));
      $$(".fav-btn").forEach((b) => {
        if (b.dataset.fav === id) {
          b.classList.remove("is-on");
          b.textContent = "☆";
        }
      });
      renderMine();
      return;
    }
    const mi = e.target.closest(".mine-item");
    if (mi) {
      openDrawer(mi.dataset.id);
      return;
    }
    const t = e.target.closest(".card, .feature, .hot-item, .tl-item");
    if (t && !e.target.closest("a[href]")) openDrawer(t.dataset.id);
  });
  $("#drawerClose").addEventListener("click", closeDrawer);
  backdrop.addEventListener("click", closeDrawer);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !drawer.hidden) closeDrawer();
  });

  /* ---------- search ---------- */
  const search = $("#search");
  search.addEventListener("input", () => {
    const q = search.value.trim().toLowerCase();
    const active = $(".section.is-visible");
    if (!active) return;
    const nodes = $$(".card, .feature, .hot-item, .mine-item, .tl-item", active);
    let hits = 0;
    nodes.forEach((n) => {
      const ok = !q || n.textContent.toLowerCase().includes(q);
      n.style.display = ok ? "" : "none";
      if (ok) hits++;
    });
    if (active.id === "timeline") {
      $$(".tl-day", active).forEach((g) => {
        const vis = $$(".tl-item", g).filter((n) => n.style.display !== "none").length;
        g.style.display = vis ? "" : "none";
        const em = $(".tl-count", g);
        if (em) em.textContent = vis + " 条";
      });
    }
    const tip = $("#emptyTip");
    if (tip) tip.hidden = !(active.id === "picked" && q && hits === 0);
    const ttip = $("#tlEmpty");
    if (ttip) ttip.hidden = !(active.id === "timeline" && q && hits === 0);
  });

  /* ---------- theme ---------- */
  const themeKey = "batteryhot-theme";
  const saved = localStorage.getItem(themeKey);
  if (saved) document.documentElement.dataset.theme = saved;
  else if (window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches)
    document.documentElement.dataset.theme = "dark";
  $("#themeBtn").addEventListener("click", () => {
    const cur = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = cur;
    localStorage.setItem(themeKey, cur);
  });
})();
