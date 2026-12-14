/* 作品页和首页弹窗共用播放器。只有用户选择作品后才请求视频。 */
(function (global) {
  "use strict";

  function sourceUrl(raw) {
    var value = String(raw || "").trim();
    if (/^<iframe[\s>]/i.test(value)) {
      var match = /\bsrc\s*=\s*["']([^"']+)["']/i.exec(value);
      value = match ? match[1].trim() : "";
    }
    if (!value) return "";
    try {
      var url = new URL(value, document.baseURI);
      if (/^https?:$/.test(url.protocol) ||
          (location.protocol === "file:" && url.protocol === "file:")) return url.href;
    } catch (err) {}
    return "";
  }

  function mount(host, work) {
    var spec = work.video || {};
    var url = sourceUrl(spec.url);
    var file = spec.type === "file";
    var key = "portfolio:progress:" + work.id;
    var timer, media, counted = false;
    host.innerHTML =
      '<div class="player">' +
        '<div class="play-status" role="status"></div>' +
        '<button class="play-retry" type="button" hidden>重新加载</button>' +
      '</div>' +
      '<div class="play-tools" hidden>' +
        '<span class="play-info"></span>' +
        '<select aria-label="播放速度">' +
          '<option value="0.75">0.75×</option><option value="1" selected>1× 正常</option>' +
          '<option value="1.25">1.25×</option><option value="1.5">1.5×</option><option value="2">2×</option>' +
        '</select>' +
      '</div>';
    var frame = host.querySelector(".player");
    var status = host.querySelector(".play-status");
    var retry = host.querySelector(".play-retry");
    var tools = host.querySelector(".play-tools");
    var speed = tools.querySelector("select");
    var info = tools.querySelector(".play-info");
    frame.style.setProperty("--ratio", work.coverRatio || 16 / 9);

    function message(text, canRetry) {
      clearTimeout(timer);
      status.textContent = text;
      status.hidden = !text;
      retry.hidden = !canRetry;
    }

    function waiting() {
      message("正在加载视频…");
      timer = setTimeout(function () {
        message("加载较慢，请检查网络连接", true);
      }, 12000);
    }

    function saveProgress() {
      if (!file || !media || !isFinite(media.duration) || !media.readyState) return;
      try {
        if (media.ended || media.currentTime < 3 || media.duration - media.currentTime < 2) {
          sessionStorage.removeItem(key);
        } else {
          sessionStorage.setItem(key, String(media.currentTime));
        }
      } catch (err) { /* 浏览器禁止会话存储时继续播放 */ }
    }

    function release() {
      clearTimeout(timer);
      if (!media) return;
      saveProgress();
      global.removeEventListener("pagehide", saveProgress);
      var previous = media;
      media = null;
      previous.remove();
      if (file) {
        previous.pause();
        previous.removeAttribute("src");
        previous.load();
      }
    }

    function start() {
      release();
      tools.hidden = true;
      if (!url) {
        message("暂无可播放的视频");
        return;
      }
      waiting();
      var item = document.createElement(file ? "video" : "iframe");
      media = item;
      item.title = work.title || "播放作品";
      // 切换作品或重试后，旧媒体的异步事件不应改变当前播放器。
      function on(name, handler) {
        item.addEventListener(name, function () {
          if (media === item) handler();
        });
      }
      on("error", function () {
        item.hidden = true;
        tools.hidden = true;
        message(navigator.onLine ? "视频暂时无法播放" : "网络已断开，请重新连接", true);
      });
      if (file) {
        item.controls = true;
        item.playsInline = true;
        item.setAttribute("webkit-playsinline", "");
        on("waiting", waiting);
        on("canplay", function () { message(""); });
        on("playing", function () {
          message("");
          if (!counted && global.PORTFOLIO_DATA.tracking) {
            counted = true;
            fetch("/api/plays", { method: "POST", body: work.id, keepalive: true }).catch(function () {});
          }
        });
        on("pause", saveProgress);
        on("ended", saveProgress);
        global.addEventListener("pagehide", saveProgress);
        function resize() {
          if (!item.videoWidth || !item.videoHeight) return;
          frame.style.setProperty("--ratio", item.videoWidth / item.videoHeight);
          info.textContent = item.videoWidth + " × " + item.videoHeight;
        }
        on("resize", resize);
        on("ratechange", function () {
          var rate = String(item.playbackRate);
          if (!speed.querySelector('option[value="' + rate + '"]')) {
            speed.add(new Option(rate + "×", rate));
          }
          speed.value = rate;
        });
        on("loadedmetadata", function () {
          resize();
          tools.hidden = false;
          item.playbackRate = Number(speed.value);
          try {
            var time = Number(sessionStorage.getItem(key));
            if (time >= 3 && time < item.duration - 2) item.currentTime = time;
          } catch (err) {}
        });
        speed.onchange = function () { item.playbackRate = Number(speed.value); };
      } else {
        item.allowFullscreen = true;
        item.allow = "autoplay; fullscreen; picture-in-picture; encrypted-media";
        on("load", function () { message(""); });
      }
      item.src = url;
      frame.prepend(item);
      if (file) {
        var playing = item.play();
        if (playing) playing.catch(function (err) {
          if (media !== item || err.name === "AbortError") return;
          if (err.name === "NotAllowedError") message("");
          else message("视频暂时无法播放", true);
        });
      }
    }

    retry.onclick = start;
    start();
    return release;
  }

  // 原生 dialog 负责焦点约束和 Escape。关闭后列表保留当前分类与滚动位置。
  function gallery(items, index, workUrl) {
    var dialog = document.createElement("dialog");
    dialog.className = "cinema";
    dialog.setAttribute("aria-labelledby", "cinema-title");
    dialog.innerHTML =
      '<div class="cinema-panel">' +
        '<header><span id="cinema-title" aria-live="polite"></span>' +
          '<button class="cinema-close" aria-label="关闭播放器" autofocus>×</button></header>' +
        '<div class="cinema-stage"></div>' +
        '<footer><button class="prev">‹ 上一部</button><span class="position"></span>' +
          '<button class="next">下一部 ›</button><a>作品详情 ↗</a></footer>' +
      '</div>';
    document.body.appendChild(dialog);
    var stage = dialog.querySelector(".cinema-stage");
    var prev = dialog.querySelector(".prev");
    var next = dialog.querySelector(".next");
    var dispose;
    function show(pos) {
      if (pos < 0 || pos >= items.length) return;
      if (dispose) dispose();
      index = pos;
      var work = items[pos];
      dialog.querySelector("#cinema-title").textContent = work.title;
      dialog.querySelector(".position").textContent = (pos + 1) + " / " + items.length;
      dialog.querySelector("a").href = workUrl(work.id);
      dialog.querySelector("a").hidden = work.id === "__showreel";
      prev.disabled = pos === 0;
      next.disabled = pos === items.length - 1;
      dispose = mount(stage, work);
    }
    prev.onclick = function () { show(index - 1); };
    next.onclick = function () { show(index + 1); };
    dialog.querySelector(".cinema-close").onclick = function () { dialog.close(); };
    dialog.onclick = function (event) {
      if (event.target === dialog) dialog.close();
    };
    dialog.onkeydown = function (event) {
      if (event.target.matches("select, video, iframe") || document.fullscreenElement) return;
      if (event.key === "ArrowLeft") show(index - 1);
      if (event.key === "ArrowRight") show(index + 1);
    };
    var swipe;
    dialog.ontouchstart = function (event) {
      swipe = null;
      if (document.fullscreenElement || event.touches.length !== 1 || event.target.closest("button, a, select, iframe")) return;
      var point = event.touches[0];
      // 保留视频底部原生控件的进度拖动手势。
      if (event.target.tagName === "VIDEO" &&
          point.clientY > event.target.getBoundingClientRect().bottom - 70) return;
      swipe = point;
    };
    dialog.ontouchcancel = function () { swipe = null; };
    dialog.ontouchend = function (event) {
      if (!swipe) return;
      var dx = event.changedTouches[0].clientX - swipe.clientX;
      var dy = event.changedTouches[0].clientY - swipe.clientY;
      if (Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(dy)) show(index + (dx < 0 ? 1 : -1));
      swipe = null;
    };
    dialog.onclose = function () {
      dispose();
      document.documentElement.classList.remove("cinema-open");
      dialog.remove();
    };
    dialog.showModal();
    document.documentElement.classList.add("cinema-open");
    show(index);
  }

  global.PortfolioPlayer = { mount: mount, gallery: gallery };
})(window);
