/* 蓄电池热榜 — 时间线「每天可收起 / 展开」
   独立小脚本，不改 app.js：事件委托绑定 .tl-dayhead，搜索命中时自动展开 */
(function () {
  "use strict";

  function initHeads() {
    document.querySelectorAll("#timeline .tl-day").forEach(function (day) {
      var h = day.querySelector(".tl-dayhead");
      if (!h || h.dataset.tlInit) return;
      h.dataset.tlInit = "1";
      h.setAttribute("role", "button");
      h.setAttribute("tabindex", "0");
      h.setAttribute("aria-expanded", day.classList.contains("is-collapsed") ? "false" : "true");
      h.title = "点击收起 / 展开";
    });
  }

  function setCollapsed(day, collapsed) {
    day.classList.toggle("is-collapsed", collapsed);
    var h = day.querySelector(".tl-dayhead");
    if (h) h.setAttribute("aria-expanded", collapsed ? "false" : "true");
  }

  function toggleHead(el) {
    var h = el && el.closest ? el.closest(".tl-dayhead") : null;
    if (!h) return false;
    var day = h.closest(".tl-day");
    if (!day) return false;
    var col = !day.classList.contains("is-collapsed");
    setCollapsed(day, col);
    return true;
  }

  document.addEventListener("click", function (e) {
    if (toggleHead(e.target)) {
      e.preventDefault();
      e.stopPropagation();
    }
  }, true);

  document.addEventListener("keydown", function (e) {
    if (e.key !== "Enter" && e.key !== " ") return;
    if (toggleHead(e.target)) e.preventDefault();
  });

  var search = document.getElementById("search");
  if (search) {
    search.addEventListener("input", function () {
      initHeads();
      if (!(search.value || "").trim()) return;
      document.querySelectorAll("#timeline .tl-day").forEach(function (day) {
        var vis = Array.prototype.filter.call(day.querySelectorAll(".tl-item"), function (it) {
          return it.style.display !== "none";
        }).length;
        if (vis) setCollapsed(day, false);
      });
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initHeads);
  } else {
    initHeads();
  }
  window.addEventListener("load", initHeads);
})();