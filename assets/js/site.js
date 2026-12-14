/* =====================================================================
 *  剪辑师作品集 · 渲染脚本（零依赖原生 JavaScript）
 * ---------------------------------------------------------------------
 *  · 按 <body data-page="home|timeline|project|about"> 分发渲染逻辑
 *  · 数据全部读取自 window.PORTFOLIO_DATA（assets/js/data.js）
 *  · 视频采用「点击封面后再注入播放器」的懒加载方式
 * ===================================================================*/

(function (global) {
  "use strict";

  var DATA = global.PORTFOLIO_DATA || {};
  var PROFILE = DATA.profile || {};
  var WORKS = Array.isArray(DATA.works) ? DATA.works : [];
  var CATEGORIES = Array.isArray(DATA.categories) ? DATA.categories : [];
  var GRAD_COUNT = 6;

  /* ---------------- 基础工具 ---------------- */

  function esc(value) {
    if (value === null || value === undefined) return "";
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function $(id) {
    return document.getElementById(id);
  }

  /* 稳定哈希：同一作品始终得到同一套占位渐变 */
  function hashIndex(str, n) {
    var s = String(str || "x");
    var h = 7;
    for (var i = 0; i < s.length; i++) {
      h = (h * 31 + s.charCodeAt(i)) % 99991;
    }
    return h % n;
  }

  /* "2025-08" -> "2025年8月" */
  function formatMonth(date, short) {
    var parts = String(date || "").split("-");
    if (parts.length < 2) return esc(date);
    if (short) return parts[0] + "." + parts[1];
    return parts[0] + "年" + parseInt(parts[1], 10) + "月";
  }

  function sortedWorks() {
    if (DATA.customOrder) return WORKS.slice();
    return WORKS.slice().sort(function (a, b) {
      return (Number(a.priority) || Infinity) - (Number(b.priority) || Infinity);
    });
  }

  function getParam(name) {
    return new URLSearchParams(global.location.search).get(name) || "";
  }

  function workUrl(id) {
    return "project.html?id=" + encodeURIComponent(id);
  }

  function linkTarget(url) {
    return /^https?:/i.test(String(url)) ? ' target="_blank" rel="noopener"' : "";
  }

  function category(w) {
    return w.category === "Ai剧" ? "AI 剧" : w.category || "未分类";
  }

  function uniqueCategories() {
    var actual = WORKS.map(category);
    return CATEGORIES.map(function (c) { return category({ category:c }); }).concat(actual)
      .filter(function (c,i,all) { return actual.indexOf(c) >= 0 && all.indexOf(c) === i; });
  }

  /* ---------------- 公共片段 ---------------- */

  // WebP 缩略图不可用时回退至上传原图，最后保留渐变占位。
  function coverImage(work, view, lowPriority) {
    if (!work.cover) return "";
    var sizes = view === "timeline" ? "(max-width: 760px) 240px, 168px" :
      view === "player" ? "(max-width: 1160px) 100vw, 1112px" :
      "(max-width: 760px) 100vw, (max-width: 1059px) 46vw, 354px";
    var responsive = work.coverSizes ? ' sizes="' + sizes + '" srcset="' + esc(work.coverSizes) + '"' : "";
    return '<img class="cover-img" alt="" decoding="async" ' +
      (lowPriority ? 'fetchpriority="low"' : view === "player" ? 'fetchpriority="high"' : 'loading="lazy"') +
      responsive + ' src="' + esc(work.cover) + '">';
  }

  function coverHtml(work) {
    var grad = "grad-" + hashIndex(work.id || work.title, GRAD_COUNT);
    var img = coverImage(work, "grid");

    return '<div class="cover ' + grad + '">' +
      '<div class="cover-fallback">' +
        '<span class="cover-fallback-cat">' + esc(work.category || "作品") + "</span>" +
        '<span class="cover-fallback-title">' + esc(work.title) + "</span>" +
      "</div>" +
      img +
      (work.duration ? '<span class="cover-duration">' + esc(work.duration) + "</span>" : "") +
      '<span class="cover-play" aria-hidden="true"></span>' +
      "</div>";
  }

  function playerHtml(work) {
    return '<button type="button" class="player cover grad-' + hashIndex(work.id, GRAD_COUNT) +
      '" style="--ratio:' + (Number(work.coverRatio) || 16 / 9) + '" aria-label="播放作品 ' + esc(work.title) + '">' +
      '<span class="cover-fallback"><span class="cover-fallback-title">' + esc(work.title) + "</span></span>" +
      coverImage(work, "player") +
      '<span class="cover-play cover-play-lg" aria-hidden="true"></span>' +
      '<span class="player-hint">播放作品</span></button>';
  }

  function chipsHtml(items) {
    if (!items || !items.length) return "";
    return '<div class="chip-list">' + items.map(function (i) {
      return '<span class="chip">' + esc(i) + "</span>";
    }).join("") + "</div>";
  }

  function metricCardsHtml(metrics) {
    if (!metrics || !metrics.length) return "";
    return '<div class="metric-grid">' + metrics.map(function (m) {
      return '<div class="metric-card">' +
        '<span class="value">' + esc(m.value) + "</span>" +
        '<span class="label">' + esc(m.label) + "</span>" +
        "</div>";
    }).join("") + "</div>";
  }

  function linkButtonsHtml(links) {
    if (!links || !links.length) return "";
    return '<div class="link-list">' + links.map(function (l) {
      return '<a class="link-btn" href="' + esc(l.url) + '"' + linkTarget(l.url) + ">" +
        esc(l.label) + "</a>";
    }).join("") + "</div>";
  }

  function workCardHtml(work) {
    return '<article class="work-card">' +
      '<a class="work-cover-link" href="' + workUrl(work.id) + '" aria-label="播放作品 ' + esc(work.title) + '">' +
        coverHtml(work) + '</a>' +
      '<div class="work-body"><h3 class="work-title"><a href="' + workUrl(work.id) + '">' +
        esc(work.title) + '</a></h3>' +
      '<div class="work-cat">' + esc([category(work),work.client,work.deliveredAt].filter(Boolean).join("  ·  ")) +
      '</div></div></article>';
  }

  function spotlight(list) {
    var limit = 5;
    var featured = list.filter(function (w) { return w.featured; });
    var slides = (DATA.customOrder || !featured.length ? list : featured).slice(0, limit);
    var reel = PROFILE.showreel;
    if (reel && reel.enabled && reel.video && reel.video.url) {
      slides.unshift(Object.assign({}, reel, { id: "__showreel", title: reel.title || "个人合集" }));
      if (slides.length > limit) slides.pop();
    }
    var copy = $("heroCopy");
    var tagline = esc(PROFILE.tagline || PROFILE.name).replace("，", "，<br>");
    copy.innerHTML = '<div class="eyebrow">' + esc(PROFILE.name) + ' &nbsp; / &nbsp; ' +
      esc((PROFILE.title || "").replace("Ai", "AI ")) + '</div><h1>' + tagline + '</h1>' +
      '<div class="hero-actions">' +
      (slides.length ? '<button class="btn btn-primary" id="watch"><i></i>播放精选</button>' : '') +
      '<a class="btn btn-ghost" href="#works">浏览作品 <span>↓</span></a></div>';
    if (!slides.length) {
      document.querySelector(".spotlight").hidden = true;
      return;
    }
    var hero = document.querySelector(".hero");
    var media = $("heroMedia");
    media.innerHTML = slides.map(function (w, i) {
      return '<div class="hero-frame">' + coverImage(w, "player", i > 0) + '</div>';
    }).join("");

    var pos = 0, timer, swipe, hovering = false;
    var paused = global.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // 手动换张或暂停结束后，留足三秒再切换。所有暂停条件共用一个计时器。
    function schedule() {
      clearTimeout(timer);
      if (slides.length < 2 || paused || hovering || swipe || document.hidden ||
          document.documentElement.classList.contains("cinema-open")) return;
      timer = setTimeout(function () { show(pos + 1); }, 3000);
    }
    function show(index) {
      media.children[pos].classList.remove("current");
      pos = (index + slides.length) % slides.length;
      var w = slides[pos];
      media.children[pos].classList.add("current");
      $("spotTitle").textContent = w.title;
      $("spotTitle").href = w.id === "__showreel" ? "#works" : workUrl(w.id);
      $("watch").lastChild.nodeValue = w.id === "__showreel" ? "播放合集" : "播放精选";
      $("spotCount").innerHTML = '<b>' + String(pos + 1).padStart(2, "0") + '</b> / ' + String(slides.length).padStart(2, "0");
      schedule();
    }
    $("spotPrev").onclick = function () { show(pos - 1); };
    $("spotNext").onclick = function () { show(pos + 1); };
    if (slides.length === 1) {
      document.querySelector(".slide-controls").hidden = true;
    } else {
      var toggle = $("spotToggle");
      function updateToggle() {
        toggle.setAttribute("aria-label", paused ? "开始自动轮播" : "暂停自动轮播");
        toggle.classList.toggle("paused", paused);
      }
      updateToggle();
      toggle.onclick = function () {
        paused = !paused;
        updateToggle();
        schedule();
      };
      $("spotTitle").addEventListener("pointerenter", function (event) {
        if (event.pointerType === "mouse") { hovering = true; schedule(); }
      });
      $("spotTitle").addEventListener("pointerleave", function (event) {
        if (event.pointerType === "mouse") { hovering = false; schedule(); }
      });
      hero.addEventListener("touchstart", function (event) {
        swipe = event.touches.length === 1 && !event.target.closest("button, a") ? event.touches[0] : null;
        schedule();
      }, { passive:true });
      hero.addEventListener("touchcancel", function () { swipe = null; schedule(); });
      hero.addEventListener("touchend", function (event) {
        if (!swipe) return;
        var dx = event.changedTouches[0].clientX - swipe.clientX;
        var dy = event.changedTouches[0].clientY - swipe.clientY;
        swipe = null;
        if (Math.abs(dx) > 50 && Math.abs(dx) > 2 * Math.abs(dy)) show(pos + (dx < 0 ? 1 : -1));
        else schedule();
      });
      document.addEventListener("visibilitychange", schedule);
      // 首页和作品网格共用播放器，打开任意影片时都暂停背景。
      new MutationObserver(schedule).observe(document.documentElement, {attributes:true, attributeFilter:["class"]});
    }
    $("watch").onclick = function () {
      global.PortfolioPlayer.gallery(slides, pos, function (id) {
        return id === "__showreel" ? "#works" : workUrl(id);
      });
    };
    $("spotTitle").onclick = function (e) {
      if (slides[pos].id === "__showreel") { e.preventDefault(); $("watch").click(); }
    };
    show(0);
  }

  function contact() {
    var rows = [["微信",PROFILE.wechat],["邮箱",PROFILE.email],["电话",PROFILE.phone]];
    var box = $("contact");
    box.innerHTML = '<div><div class="eyebrow">CONTACT</div><h2>联系合作</h2>' +
      '<p>' + esc([PROFILE.location,PROFILE.title].filter(Boolean).join(" · ")) + '</p></div>' +
      '<div class="connect-card">' + rows.filter(function (r) { return r[1]; }).map(function (r) {
        return '<div class="connect-row"><span class="connect-label">' + r[0] + '</span>' +
          '<span class="connect-value">' + esc(r[1]) + '</span>' +
          '<button type="button" class="connect-copy">复制</button></div>';
      }).join("") + '</div>';
    box.addEventListener("click", function (e) {
      var btn = e.target.closest(".connect-copy");
      if (!btn) return;
      var value = btn.previousElementSibling;
      function manual() {
        var range = document.createRange();
        range.selectNodeContents(value);
        global.getSelection().removeAllRanges();
        global.getSelection().addRange(range);
        btn.textContent = "请手动复制";
      }
      if (navigator.clipboard) navigator.clipboard.writeText(value.textContent).then(function () {
        btn.textContent = "已复制";
      }, manual);
      else manual();
      setTimeout(function () { btn.textContent = "复制"; }, 2000);
    });
  }

  function renderBrand() {
    var name = PROFILE.name || "";
    var brand = $("brandName");
    if (brand) brand.textContent = name || "作品集";
  }

  function renderFooter() {
    var el = $("footerText");
    if (el) {
      el.innerHTML = "&copy; " + new Date().getFullYear() + " " + esc(PROFILE.name || "") +
        " · " + esc(PROFILE.title || "");
    }
  }

  function bindCovers() {
    document.addEventListener("error", function (event) {
      var img = event.target;
      if (!img.classList || !img.classList.contains("cover-img")) return;
      if (img.hasAttribute("srcset")) img.removeAttribute("srcset");
      else img.style.display = "none";
    }, true);
    document.addEventListener("load", function (event) {
      var img = event.target;
      if (!img.classList || !img.classList.contains("cover-img")) return;
      var frame = img.closest(".cover");
      if (!frame) return;
      if (frame.classList.contains("player")) {
        frame.style.setProperty("--ratio", img.naturalWidth / img.naturalHeight);
      } else if (img.naturalWidth < img.naturalHeight) {
        // 竖版构图完整保留，侧边使用同一张已加载图片柔化铺底。
        frame.classList.add("portrait");
        frame.style.setProperty("--poster", "url(" + JSON.stringify(img.currentSrc || img.src) + ")");
      }
    }, true);
  }

  /* ---------------- 页面渲染 ---------------- */

  var App = {

    /* ---------- 首页：Showreel + 类型筛选 + 作品网格 ---------- */
    home: function () {
      var list = sortedWorks();
      spotlight(list);
      contact();
      var bar = $("filterBar");
      var cats = ["全部"].concat(list.some(function (w) { return w.featured; }) ? ["精选"] : [], uniqueCategories());
      var currentFilter = "全部";
      try { currentFilter = sessionStorage.getItem("portfolio:filter") || "全部"; } catch (err) {}
      if (cats.indexOf(currentFilter) < 0) currentFilter = "全部";
      bar.innerHTML = cats.map(function (c) {
        return '<button type="button" class="filter-btn">' + esc(c) + '</button>';
      }).join("");
      bar.onclick = function (event) {
        var button = event.target.closest("button");
        if (!button) return;
        currentFilter = button.textContent;
        if (bar.scrollWidth > bar.clientWidth) bar.scrollLeft = button.offsetLeft - bar.offsetLeft - 12;
        try { sessionStorage.setItem("portfolio:filter", currentFilter); } catch (err) {}
        renderGrid(currentFilter);
      };
      var visibleWorks;
      var workGrid = $("workGrid");
      if (workGrid && global.PortfolioPlayer && global.HTMLDialogElement) {
        workGrid.addEventListener("click", function (event) {
          var link = event.target.closest(".work-cover-link");
          if (!link || event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
          var pos = Array.prototype.indexOf.call(workGrid.querySelectorAll(".work-cover-link"), link);
          if (pos < 0) return;
          event.preventDefault();
          global.PortfolioPlayer.gallery(visibleWorks, pos, workUrl);
        });
      }

      function renderGrid(cat) {
        var grid = $("workGrid");
        if (!grid) return;
        var items = list.filter(function (w) {
          return cat === "全部" || (cat === "精选" ? w.featured : category(w) === cat);
        });
        $("workCount").textContent = String(items.length).padStart(2, "0");
        Array.prototype.forEach.call(bar.children, function (b) {
          b.classList.toggle("active", b.textContent === cat);
          b.setAttribute("aria-pressed", String(b.textContent === cat));
        });
        if (!items.length) {
          grid.innerHTML = '<div class="empty-state">暂无作品</div>';
          return;
        }
        visibleWorks = items;
        grid.innerHTML = items.map(workCardHtml).join("");
      }

      renderGrid(currentFilter);
    },

    /* ---------- 时间线：按交付时间倒序的剪辑作品时间轴 ---------- */
    timeline: function () {
      var box = $("timelineBox");
      if (!box) return;
      var list = sortedWorks().sort(function (a,b) {
        return (b.deliveredAt || "").localeCompare(a.deliveredAt || "");
      });
      $("timelineCount").textContent = "共 " + list.length + " 件作品";
      if (!list.length) {
        box.innerHTML = '<div class="empty-state">暂无作品</div>';
        return;
      }

      var groups = [];
      list.forEach(function (w) {
        var key = w.deliveredAt || "";
        var last = groups[groups.length - 1];
        if (!last || last.key !== key) {
          groups.push({ key: key, items: [w] });
        } else {
          last.items.push(w);
        }
      });

      box.innerHTML = '<div class="timeline">' + groups.map(function (g) {
        var items = g.items.map(function (w) {
          var metrics = (w.results || []).slice(0, 3).map(function (m) {
            return '<span class="tl-metric"><b>' + esc(m.value) + "</b> " + esc(m.label) + "</span>";
          }).join("");

          return '<div class="tl-item">' +
            '<a class="tl-thumb" href="' + workUrl(w.id) + '" aria-label="' + esc(w.title) + '">' +
              '<div class="cover ' + "grad-" + hashIndex(w.id, GRAD_COUNT) + '">' +
                '<div class="cover-fallback"><span class="cover-fallback-title">' + esc(w.category || "") + "</span></div>" +
                coverImage(w, "timeline") +
              "</div>" +
            "</a>" +
            '<div class="tl-body">' +
              '<div class="tl-head">' +
                "<h3><a href=" + '"' + workUrl(w.id) + '"' + ">" + esc(w.title) + "</a></h3>" +
                '<span class="tl-client">' + esc(w.client || "") + "</span>" +
              "</div>" +
              '<div class="tl-meta">' +
                [category(w), w.duration, (w.roles || []).join(" / ")].filter(Boolean).map(function (v) {
                  return "<span>" + esc(v) + "</span>";
                }).join("") +
              "</div>" +
              '<p class="tl-summary">' + esc(w.summary) + "</p>" +
              (metrics ? '<div class="tl-metrics">' + metrics + "</div>" : "") +
              '<div class="tl-foot"><a href="' + workUrl(w.id) + '">查看作品详情 →</a></div>' +
            "</div>" +
            "</div>";
        }).join("");

        return '<div class="tl-group">' +
          '<span class="tl-month">' + (formatMonth(g.key) || "未标注日期") + "</span>" +
          items +
          "</div>";
      }).join("") + "</div>";
    },

    /* ---------- 作品详情 ---------- */
    project: function () {
      var box = $("projectDetail");
      if (!box) return;

      var id = getParam("id");
      var current = null;
      for (var i = 0; i < WORKS.length; i++) {
        if (String(WORKS[i].id) === id) { current = WORKS[i]; break; }
      }

      if (!current) {
        box.innerHTML = '<div class="container section"><div class="empty-state">' +
          "<h2>" + (id ? "未找到对应作品" : "请从作品列表进入详情页") + "</h2>" +
          "<p>" + (id
            ? "作品暂不可用或不在当前链接的可见范围内。"
            : "请选择要查看的作品。") + "</p>" +
          '<a class="btn btn-primary" href="index.html">返回首页</a>' +
          "</div></div>";
        return;
      }

      var ordered = sortedWorks();
      var pos = ordered.map(function (w) { return w.id; }).indexOf(current.id);
      var newer = pos > 0 ? ordered[pos - 1] : null;
      var older = pos >= 0 && pos < ordered.length - 1 ? ordered[pos + 1] : null;

      var approach = (current.approach && current.approach.length)
        ? '<ul class="detail-list">' + current.approach.map(function (a) {
            return "<li>" + esc(a) + "</li>";
          }).join("") + "</ul>"
        : "";

      document.title = current.title + " · " + PROFILE.name;
      function block(title, content) {
        return content ? '<section class="detail-block"><h2>' + title + '</h2>' + content + '</section>' : "";
      }
      var meta = [current.client, formatMonth(current.deliveredAt), current.duration].filter(Boolean);
      box.innerHTML = '<section class="detail-top container">' +
        '<div class="breadcrumb"><a href="index.html#works">作品集</a> / ' + esc(category(current)) + '</div>' +
        '<h1 class="detail-title">' + esc(current.title) + '</h1>' +
        (meta.length ? '<div class="detail-meta">' + esc(meta.join(" · ")) + '</div>' : "") +
        (current.summary ? '<p class="detail-summary">' + esc(current.summary) + '</p>' : "") +
        '</section><div class="container section"><div class="detail-player">' + playerHtml(current) + '</div>' +
        block("项目背景与需求", current.background && '<p>' + esc(current.background) + '</p>') +
        block("创作思路与关键处理", current.approach && current.approach.length ? approach : "") +
        block("担任职责", chipsHtml(current.roles)) +
        block("使用软件", chipsHtml(current.software)) +
        block("成果数据", metricCardsHtml(current.results)) +
        block("相关链接", linkButtonsHtml(current.links)) +
        '<nav class="detail-nav">' +
        (newer ? '<a href="' + workUrl(newer.id) + '">← ' + esc(newer.title) + '</a>' : "") +
        '<a href="index.html#works">全部作品</a>' +
        (older ? '<a href="' + workUrl(older.id) + '">' + esc(older.title) + ' →</a>' : "") +
        '</nav></div>';
      var host = box.querySelector(".detail-player");
      host.querySelector(".player").addEventListener("click", function () {
        global.PortfolioPlayer.mount(host, current);
      });
    },

    /* ---------- 关于：擅长方向 / 软件 / 品牌 / 流程 / 联系方式 ---------- */
    about: function () {
      var box = $("aboutContent");
      if (!box) return;

      var list = sortedWorks();
      var years = list.filter(function (w) { return w.deliveredAt; }).map(function (w) { return w.deliveredAt.slice(0,4); }).sort().reverse();
      var span = years.length ? years[years.length - 1] + " - " + years[0] : "—";

      var strengths = (PROFILE.strengths || []).map(function (s) {
        return '<div class="strength-card"><h3>' + esc(s.title) + "</h3><p>" + esc(s.desc) + "</p></div>";
      }).join("");

      var software = (PROFILE.software || []).map(function (g) {
        return '<div class="skill-group"><h4>' + esc(g.group) + "</h4>" + chipsHtml(g.items) + "</div>";
      }).join("");

      var brands = (PROFILE.brands || []).map(function (b) {
        return '<span class="brand-chip">' + esc(b) + "</span>";
      }).join("");

      var flow = (PROFILE.workflow || []).map(function (f, i) {
        return '<li class="flow-item">' +
          '<span class="flow-index">' + String(i + 1).padStart(2, "0") + "</span>" +
          '<div class="flow-body"><h4>' + esc(f.title) + "</h4><p>" + esc(f.desc) + "</p></div>" +
          "</li>";
      }).join("");

      var contactRows = [
        ["邮箱", PROFILE.email ? '<a href="mailto:' + esc(PROFILE.email) + '">' + esc(PROFILE.email) + "</a>" : "—"],
        ["电话", esc(PROFILE.phone || "—")],
        ["微信", esc(PROFILE.wechat || "—")],
        ["城市", esc(PROFILE.location || "—")]
      ].map(function (row) {
        return '<li><span class="k">' + row[0] + '</span><span class="v">' + row[1] + "</span></li>";
      }).join("");

      var external = (PROFILE.links || []).length
        ? '<div class="link-list" style="margin-top:16px">' + PROFILE.links.map(function (l) {
            return '<a class="link-btn" href="' + esc(l.url) + '"' + linkTarget(l.url) + ">" + esc(l.label) + "</a>";
          }).join("") + "</div>"
        : "";

      box.innerHTML =
        '<div class="container section">' +
          '<div class="section-head"><h2>关于我</h2><p>' + esc(PROFILE.title || "") + "</p></div>" +
          '<p class="section-sub">' + esc(PROFILE.bio || "") + "</p>" +

          '<div class="section-head" style="margin-top:44px"><h2>擅长方向与风格</h2>' +
            "<p>商业表达与情绪节奏并重</p></div>" +
          '<div class="strength-grid">' + strengths + "</div>" +

          '<div class="two-col" style="margin-top:44px">' +
            '<div class="about-card"><h3>软件与工具</h3>' + software + "</div>" +
            '<div class="about-card"><h3>联系方式</h3>' +
              '<ul class="info-list">' + contactRows + "</ul>" + external + "</div>" +
          "</div>" +

          (brands ? '<div class="section-head" style="margin-top:44px"><h2>合作品牌</h2></div>' +
            '<div class="brand-wall">' + brands + "</div>" : "") +

          '<div class="section-head" style="margin-top:44px"><h2>工作流程</h2>' +
            "<p>从需求对齐到多规格交付</p></div>" +
          '<ul class="flow-list">' + flow + "</ul>" +

          '<div class="section-head" style="margin-top:44px"><h2>成果概览</h2>' +
            "</div>" +
          '<div class="metric-grid">' +
            '<div class="metric-card"><span class="value">' + WORKS.length + '</span><span class="label">收录作品</span></div>' +
            '<div class="metric-card"><span class="value">' + uniqueCategories().length + '</span><span class="label">作品类型</span></div>' +
            (brands ? '<div class="metric-card"><span class="value">' + PROFILE.brands.length + '</span><span class="label">合作品牌</span></div>' : "") +
            (years.length ? '<div class="metric-card"><span class="value">' + esc(span) + '</span><span class="label">作品时间跨度</span></div>' : "") +
          "</div>" +
          '<p class="section-sub" style="margin-top:18px"><a href="timeline.html">前往时间线查看全部作品 →</a></p>' +
        "</div>";
    }
  };

  /* ---------------- 初始化 ---------------- */

  function initNav() {
    var toggle = $("navToggle");
    var nav = $("siteNav");
    if (!toggle || !nav) return;

    toggle.addEventListener("click", function () {
      var open = nav.classList.toggle("open");
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
    });

    nav.addEventListener("click", function (e) {
      if (e.target && e.target.tagName === "A") {
        nav.classList.remove("open");
        toggle.setAttribute("aria-expanded", "false");
      }
    });
  }

  function init() {
    initNav();
    renderBrand();
    renderFooter();
    bindCovers();
    var page = document.body.getAttribute("data-page");
    if (page && typeof App[page] === "function") {
      App[page]();
      if (page === "home" && /^#(works|contact)$/.test(location.hash)) {
        $(location.hash.slice(1)).scrollIntoView({behavior:"instant"});
      }
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }

  global.CutSite = App;
})(window);
