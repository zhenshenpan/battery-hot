/* =========================================================
   AI 评分层：评分角标、近 7 日 AI 评分变化图、抽屉里的评分依据
   ========================================================= */
(function () {
  "use strict";
  const D = window.BATTERY_NEWS;
  if (!D) return;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = (s = "") =>
    String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  const map = {};
  (D.picked || []).forEach((p) => (map[p.id] = p));
  (D.hot || []).forEach((h) => (map["h" + h.rank] = h));
  ((window.BATTERY_TIMELINE && window.BATTERY_TIMELINE.items) || []).forEach((x) => {
    if (typeof x.score === "number") map[x.id] = { score: x.score, basis: "", importance: "", caveats: [] };
  });
  const hasAI = Object.keys(map).some((k) => typeof map[k].score === "number");
  if (!hasAI) return;

  const level = (s) => (s >= 75 ? "high" : s >= 55 ? "mid" : "low");
  function badgeHTML(it) {
    if (!it || typeof it.score !== "number") return "";
    const n = (it.caveats || []).length;
    return `<span class="ai-badge ai-${level(it.score)}" title="${esc((it.importance || "") + (n ? "｜注意 " + n + " 条" : ""))}">AI ${it.score}${n ? `<i class="ai-flag">${n}</i>` : ""}</span>`;
  }

  /* ---------- 近 7 日 AI 评分变化图：≥70 分且历史够两天才画 ---------- */
  const TREND_MIN = 70;
  function scoreTrendSVG(series, score) {
    const pts = (series || []).filter((p) => typeof p.s === "number");
    const has = typeof score === "number";
    if (!has || score < TREND_MIN || pts.length < 2) {
      let why;
      if (!has) why = "本期暂无 AI 评分";
      else if (score < TREND_MIN) why = `评分 ${score}，不到 ${TREND_MIN} 分不画走势`;
      else why = "历史评分不足两天，明日起画走势";
      return `<div class="trend-empty"><span>近 7 日 AI 评分</span><b>${has ? score : "—"}</b> 分 · ${esc(why)}</div>`;
    }
    const w = 100, h = 56, padX = 4, padY = 8;
    const vals = pts.map((p) => p.s);
    const lo = Math.max(0, Math.min(...vals) - 5);
    const hi = Math.min(100, Math.max(...vals, score) + 5);
    const span = Math.max(hi - lo, 6);
    const step = (w - padX * 2) / (pts.length - 1);
    const coords = pts.map((p, i) => {
      const x = padX + i * step;
      const y = h - padY - ((p.s - lo) / span) * (h - padY * 2);
      return [x.toFixed(1), y.toFixed(1)];
    });
    const line = coords.map((c) => c.join(",")).join(" ");
    const dots = coords
      .map((c, i) => `<circle cx="${c[0]}" cy="${c[1]}" r="${i === pts.length - 1 ? 2.8 : 2}" fill="var(--accent)"/>`)
      .join("");
    const labels = pts
      .map((p, i) => `<span class="tl${i === pts.length - 1 ? " on" : ""}">${esc(p.d)}</span>`)
      .join("");
    return `<div class="trend-chart">
      <div class="trend-cap">近 7 日 AI 评分变化</div>
      <svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">
        <polyline points="${line}" fill="none" stroke="var(--accent)" stroke-width="1.6" stroke-opacity=".85" vector-effect="non-scaling-stroke"/>
        ${dots}
      </svg>
      <div class="trend-labels">${labels}</div>
    </div>`;
  }

  const feat = (D.picked || [])[0];
  const holder = $(".feature-side .spark");
  if (feat && holder && typeof feat.score === "number") {
    const box = document.createElement("div");
    box.className = "trend-box";
    box.innerHTML = scoreTrendSVG(feat.aiSeries, feat.score);
    holder.replaceWith(box);
  }

  /* ---------- 角标 ---------- */
  $$(".card").forEach((el) => {
    const it = map[el.dataset.id];
    const top = $(".card-top", el);
    if (!it || !top) return;
    const heat = $(".card-heat", top);
    if (heat) heat.insertAdjacentHTML("beforebegin", badgeHTML(it));
    else top.insertAdjacentHTML("beforeend", badgeHTML(it));
  });
  $$(".hot-item").forEach((el) => {
    const it = map[el.dataset.id];
    const meta = $(".hot-meta", el);
    if (!it || !meta) return;
    const tag = $(".chip.tag", meta);
    if (tag) tag.insertAdjacentHTML("afterend", badgeHTML(it));
    else meta.insertAdjacentHTML("afterbegin", badgeHTML(it));
  });

  /* ---------- 抽屉增强 ---------- */
  function aiBlock(it) {
    if (!it || typeof it.score !== "number") return null;
    const lv = level(it.score);
    const hasDetail = !!(it.basis || it.importance || (it.caveats || []).length);
    const div = document.createElement("div");
    div.className = "ai-block ai-" + lv;
    if (!hasDetail) {
      div.innerHTML = `
        <div class="ai-score-wrap">
          <div class="ai-score-num">${it.score}<small>/100</small></div>
          <div class="ai-score-label">AI 评分</div>
        </div>
        <div class="ai-text">
          <div class="ai-v ai-muted">时间线里的长尾条目只做了 AI 评分，没有单独写判断依据。</div>
        </div>`;
      return div;
    }
    const cav = (it.caveats || []).length
      ? `<ul class="ai-cav">${it.caveats.map((c) => `<li>${esc(c)}</li>`).join("")}</ul>`
      : `<p class="ai-cav-none">未发现明显的口径问题或通稿痕迹。</p>`;
    div.innerHTML = `
      <div class="ai-score-wrap">
        <div class="ai-score-num">${it.score}<small>/100</small></div>
        <div class="ai-score-label">AI 评分</div>
      </div>
      <div class="ai-text">
        <div class="ai-k">评分依据</div>
        <div class="ai-v">${esc(it.basis || "—")}</div>
        <div class="ai-k">行业重要性</div>
        <div class="ai-v">${esc(it.importance || "—")}</div>
        <div class="ai-k">需要注意</div>
        ${cav}
      </div>`;
    return div;
  }

  document.addEventListener("click", (e) => {
    const t = e.target.closest(".card, .feature, .hot-item, .tl-item");
    if (!t || e.target.closest("a[href]")) return;
    const it = map[t.dataset.id];
    setTimeout(() => {
      const body = $("#drawerBody");
      if (!body || !it || body.querySelector(".ai-block")) return;
      const blk = aiBlock(it);
      if (!blk) return;
      const h2 = $("h2", body);
      if (h2) h2.insertAdjacentElement("afterend", blk);
      else body.insertBefore(blk, body.firstChild);
    }, 0);
  });
})();
