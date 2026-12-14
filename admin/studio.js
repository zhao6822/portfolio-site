(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const demo = window.STUDIO_PREVIEW;
  const sessionKey = "portfolio_links_token";
  const paths = {
    grid:"M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
    star:"m12 2 3 6.5 7 1-5 5 1.2 7L12 18l-6.2 3.5 1.2-7-5-5 7-1z",
    eyeOff:"m3 3 18 18M10 5.3Q17 4 22 12q-1 2-3 4M6 6.5Q3 9 2 12q5 9 14 6M10 10a3 3 0 0 0 4 4",
    image:"M5 3h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2V5q0-2 2-2ZM3 18l5-5 3 3 5-6 5 6M9 8a1.5 1.5 0 1 0 0 .1Z",
    users:"M2 20v-2q0-4 6-4t6 4v2M8 4a3.5 3.5 0 1 1-.1 0ZM15 4a3.5 3.5 0 0 1 0 7m2 3q5 0 5 5v1",
    film:"M3 4h18v16H3zM7 4v16M17 4v16M3 9h4m10 0h4M3 15h4m10 0h4M7 12h10",
    settings:"m10 2 4 0 1 2.5 2 1 2.5-.3 2 3.5-1.7 2v2.6l1.7 2-2 3.5-2.5-.3-2 1L14 22h-4l-1-2.5-2-1-2.5.3-2-3.5 1.7-2v-2.6l-1.7-2 2-3.5 2.5.3 2-1ZM12 8.5a3.5 3.5 0 1 0 .1 0Z",
    external:"M7 17 18 6M7 6h11v11",logout:"M10 4H4v16h6m-1-8h12m-5-5 5 5-5 5",
    search:"M10.5 3a7.5 7.5 0 1 0 .1 0ZM16 16l5 5", menu:"M3 6h18M3 12h18M3 18h18",
    plus:"M12 5v14M5 12h14",sort:"M7 20V4L3 8m4-4 4 4m6-4v16l-4-4m4 4 4-4",
    down:"m6 9 6 6 6-6",list:"M8 5h13M8 12h13M8 19h13M3 5h.5M3 12h.5M3 19h.5",
    x:"m5 5 14 14M19 5 5 19",upload:"M12 16V3M7 8l5-5 5 5M4 15v5h16v-5",
    more:"M5 12h.1M12 12h.1M19 12h.1",edit:"m4 16 13-13 4 4L8 20l-5 1zM14 6l4 4",
    github:"M9 22v-4q0-1 .5-1.5C3 16 2 10 5 7q-.5-2 0-4 2 0 4 1.5a12 12 0 0 1 6 0Q17 3 19 3q.5 2 0 4c3 3 2 9-4.5 9.5Q15 17 15 18v4M9 20q-4 1-5-2l-2-1"
  };
  const icon = name => `<svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${name === "more" ? 3.6 : 1.8}" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`;
  const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
  document.querySelectorAll("[data-icon]").forEach(el => el.outerHTML = icon(el.dataset.icon));
  document.querySelectorAll("[data-brand]").forEach(el => el.append($("brand").content.cloneNode(true)));

  const pages = {all:"作品库", featured:"首页精选", hidden:"已隐藏", media:"封面素材"};
  const nav = document.querySelectorAll("[data-page]");
  const categoryLabel = value => value === "Ai剧" ? "AI 剧" : value || "未分类";
  let state, categories, page = "all", filter = null, view = "grid", toastTimer;
  let popup, edited, selected, image, busy = false, dirty = false;
  const field = key => $("edit").elements.namedItem(key);

  function toast(message) {
    $("toast").hidden = false;
    $("toast").textContent = message;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $("toast").hidden = true, 3800);
  }

  async function api(body) {
    const headers = {Authorization:"Bearer " + sessionStorage.getItem(sessionKey)};
    if (body) headers["Content-Type"] = "application/json";
    const res = await fetch("/api/works", {method:body ? "POST":"GET", headers, body:JSON.stringify(body), cache:"no-store"});
    if (res.status === 401) sessionStorage.removeItem(sessionKey);
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.version) throw new Error(data.error || "无法连接作品服务，请稍后重试。");
    return data;
  }

  async function start() {
    $("notice").textContent = "正在读取作品…";
    $("login").disabled = true;
    try {
      state = demo || await api();
      categories = [...new Set([...state.categories, ...state.works.map(w => w.category)].filter(Boolean))];
      field("category").innerHTML = ["", ...categories].map(c => `<option value="${esc(c)}">${esc(categoryLabel(c))}</option>`).join("");
      $("categories").innerHTML = [null,...categories,""].map((c,i) =>
        `<button data-category="${i}">${i ? esc(categoryLabel(c)) : "全部"}</button>`).join("");
      $("categoryFilter").innerHTML = [null,...categories,""].map((c,i) =>
        `<option value="${i}">${i ? esc(categoryLabel(c)) : "全部分类"}</option>`).join("");
      $("categoryFilter").onchange = () => {
        filter = [null,...categories,""][$("categoryFilter").selectedIndex];
        render();
      };
      $("categories").onclick = e => {
        if (!e.target.closest("button")) return;
        filter = [null,...categories,""][Number(e.target.closest("button").dataset.category)];
        render();
      };
      render();
      $("signin").hidden = true;
      $("app").hidden = false;
    } catch (error) {
      $("notice").textContent = error.message;
    } finally { $("login").disabled = false; }
  }

  $("login").onclick = () => {
    popup = window.open("/api/auth","studio_oauth","width=560,height=700");
    $("notice").textContent = popup ? "请在弹窗中完成 GitHub 授权。" : "请允许浏览器弹窗后重试。";
  };
  window.addEventListener("message", e => {
    if (!popup || e.source !== popup || e.origin !== location.origin) return;
    if (e.data === "authorizing:github") return popup.postMessage(e.data, location.origin);
    const match = typeof e.data === "string" && /^authorization:github:(success|error):(.+)$/.exec(e.data);
    if (!match) return;
    popup.close();
    popup = null;
    try {
      const payload = JSON.parse(match[2]);
      if (match[1] !== "success" || !payload.token) throw new Error(payload.message || "登录失败");
      sessionStorage.setItem(sessionKey,payload.token);
      start();
    } catch (error) { $("notice").textContent = error.message; }
  });
  $("logout").onclick = () => {
    sessionStorage.removeItem(sessionKey);
    location.reload();
  };

  function art(cover, eager = false) {
    const thumb = cover && Object.hasOwn(state.thumbs, cover) ? state.thumbs[cover] : null;
    const src = thumb || (/^\/?assets\/(uploads|covers|previews)\//.test(cover) ? "/" + cover.replace(/^\//,"") : "");
    return `<span class="art">${src ? `<img alt="" loading="${eager ? "eager":"lazy"}" src="${esc(src)}">` :
      `<span class="placeholder">${icon("image")}暂无封面</span>`}</span>`;
  }
  document.addEventListener("load", e => {
    if (e.target instanceof HTMLImageElement && e.target.naturalHeight > e.target.naturalWidth) e.target.classList.add("portrait");
  }, true);
  document.addEventListener("error", e => {
    if (e.target instanceof HTMLImageElement) e.target.outerHTML = `<span class="placeholder">${icon("image")}封面暂不可用</span>`;
  }, true);

  function card(w) {
    const title = esc(w.title);
    const marker = w.hidden ? icon("eyeOff")+"已隐藏" : w.featured ? icon("star")+"精选" : "";
    return `<article class="card" data-id="${esc(w.id)}">
      <button class="open" aria-label="编辑 ${title}" title="${title}">
        ${art(w.cover)}
        ${marker ? `<span class="marker ${w.hidden?"off":""}">${marker}</span>`:""}
        <span class="info"><strong>${title}</strong><span class="meta">
          <span>${esc(categoryLabel(w.category))}</span>
          <span class="status ${w.hidden?"off":""}">${w.hidden?"已隐藏":"已展示"}</span>
          ${w.duration ? `<span>${esc(w.duration)}</span>`:""}
        </span></span>
      </button>
      <button class="icon more" aria-label="${title} 更多操作" aria-expanded="false">${icon("more")}</button>
    </article>`;
  }
  function asset(w) {
    return `<button class="asset" data-id="${esc(w.id)}">${art(w.cover)}<strong>${esc(w.title)}</strong></button>`;
  }
  const uniqueCovers = works => [...new Map(works.filter(w => w.cover).map(w => [w.cover,w])).values()];
  function render() {
    const query = $("query").value.trim().toLowerCase();
    let works = state.works;
    for (const button of nav) {
      const key = button.dataset.page;
      const items = key === "media" ? uniqueCovers(state.works) : state.works.filter(w => key === "all" || w[key]);
      if (button.querySelector("small")) button.querySelector("small").textContent = items.length;
      button.classList.toggle("active",key === page);
      button.setAttribute("aria-pressed",key === page);
      if (key === page) works = items;
    }
    works = works.filter(w => (filter === null || (w.category || "") === filter) &&
      [w.title,w.client,w.id,w.category].some(s => s?.toLowerCase().includes(query)));
    switch ($("order").value) {
      case "priority": works.sort((a,b) => (Number(a.priority)||Infinity) - (Number(b.priority)||Infinity)); break;
      case "date": works.sort((a,b) => (b.deliveredAt||"").localeCompare(a.deliveredAt||"")); break;
      case "title": works.sort((a,b) => a.title.localeCompare(b.title,"zh-CN")); break;
    }
    [...$("categories").children].forEach((el,i) => {
      const active = [null,...categories,""][i] === filter;
      if (active) $("categoryFilter").selectedIndex = i;
      el.classList.toggle("active",active);
      el.setAttribute("aria-pressed",active);
    });
    $("heading").textContent = pages[page];
    $("count").textContent = works.length + (page === "media" ? " 张封面" : " 件作品");
    $("cards").innerHTML = works.map(page === "media" ? asset : card).join("");
    $("empty").hidden = !!works.length;
    $("cards").classList.toggle("rows",view === "list" && page !== "media");
    document.querySelector(".views").hidden = page === "media";
    for (const id of ["grid","list"]) {
      $(id).classList.toggle("active",id === view);
      $(id).setAttribute("aria-pressed",id === view);
    }
  }

  function navigate(key) {
    page = key;
    $("query").value = "";
    filter = null;
    $("categories").scrollLeft = 0;
    $("app").classList.remove("navOpen");
    window.scrollTo(0,0);
    render();
  }
  nav.forEach(button => button.onclick = () => navigate(button.dataset.page));
  $("query").oninput = render;
  $("order").onchange = render;
  $("grid").onclick = () => { view="grid"; render(); };
  $("list").onclick = () => { view="list"; render(); };
  $("reset").onclick = () => navigate("all");
  $("menu").onclick = () => $("app").classList.add("navOpen");
  $("shade").onclick = () => $("app").classList.remove("navOpen");

  function closeOptions() {
    const menu = document.querySelector(".options");
    if (!menu) return;
    menu.parentElement.querySelector(".more").setAttribute("aria-expanded","false");
    menu.remove();
  }
  document.addEventListener("click", e => { if (!e.target.closest(".more")) closeOptions(); });
  document.addEventListener("keydown", e => {
    if ($("editor").open || $("app").hidden) return;
    if (e.key === "Escape") { closeOptions(); $("shade").click(); }
    if (e.key === "/" && e.target !== $("query")) { e.preventDefault(); $("query").focus(); }
  });
  $("cards").onclick = e => {
    const item = e.target.closest("[data-id]");
    if (!item) return;
    const work = state.works.find(w => w.id === item.dataset.id);
    const more = e.target.closest(".more");
    if (more) {
      const wasOpen = item.querySelector(".options");
      closeOptions();
      if (wasOpen) return;
      more.setAttribute("aria-expanded","true");
      item.insertAdjacentHTML("beforeend",`<div class="options">
        <button data-action="edit">${icon("edit")}编辑作品</button>
        <button data-action="featured">${icon("star")}${work.featured?"取消精选":"设为精选"}</button>
        <button data-action="hidden">${icon("eyeOff")}${work.hidden?"恢复展示":"隐藏作品"}</button></div>`);
      return;
    }
    const action = e.target.closest("[data-action]")?.dataset.action;
    openEditor(work);
    if (action && action !== "edit") {
      field(action).checked = !work[action];
      dirty = true;
      field(action).focus();
    }
  };

  const textKeys = ["title","id","category","client","duration","deliveredAt","summary","background"];
  function feedback(message,error=false) {
    $("feedback").textContent = message;
    $("feedback").classList.toggle("error",error);
  }
  function preview() {
    $("preview").innerHTML = art(selected,true) + "<strong></strong>";
    if (image) {
      $("preview").querySelector(".art").innerHTML = '<img alt="新封面">';
      $("preview").querySelector("img").src = image;
    }
    $("preview").querySelector("strong").textContent = field("title").value || "未命名作品";
  }
  function openEditor(work) {
    edited = work;
    selected = work?.cover || "";
    image = null;
    dirty = false;
    $("edit").reset();
    $("file").value = "";
    $("editorTitle").textContent = work ? "编辑作品" : "新建作品";
    for (const key of textKeys) field(key).value = work?.[key] || "";
    field("id").readOnly = !!work;
    field("priority").value = work?.priority ?? "";
    if (!work && filter) field("category").value = filter;
    field("featured").checked = !!work?.featured;
    field("hidden").checked = !!work?.hidden;
    field("type").value = work?.video?.type || "file";
    field("url").value = work?.video?.url || "";
    preview();
    feedback(demo ? "仅修改预览副本，刷新后还原。" : "保存会提交到 main，部署完成后生效。");
    $("editor").showModal();
    $("editor").querySelector(".fields").scrollTop = 0;
    if (innerWidth > 820) field("title").focus({preventScroll:true});
  }
  $("add").onclick = () => openEditor(null);
  field("title").oninput = () => {
    $("preview").querySelector("strong").textContent = field("title").value || "未命名作品";
  };
  $("edit").oninput = () => { dirty = true; };
  function cancel() {
    if (!busy && (!dirty || confirm("放弃未保存的修改？"))) $("editor").close();
  }
  document.querySelectorAll(".cancel").forEach(button => button.onclick = cancel);
  $("editor").oncancel = e => { e.preventDefault(); cancel(); };
  window.addEventListener("beforeunload", e => {
    if (busy || (dirty && $("editor").open)) { e.preventDefault(); e.returnValue = ""; }
  });
  $("choose").onclick = () => {
    $("gallery").innerHTML = uniqueCovers(state.works).map(asset).join("") || "暂无作品封面，请上传。";
    $("picker").showModal();
  };
  $("gallery").onclick = e => {
    const item = e.target.closest(".asset");
    if (!item) return;
    selected = state.works.find(w => w.id === item.dataset.id).cover;
    image = null;
    dirty = true;
    preview();
    $("picker").close();
  };
  $("closePicker").onclick = () => $("picker").close();

  function lock(value) {
    busy = value;
    $("edit").inert = value;
  }
  $("upload").onclick = () => $("file").click();
  $("file").onchange = async () => {
    const file = $("file").files[0];
    if (!file) return;
    lock(true);
    try {
      if (file.size > 15 * 1024 * 1024 || !["image/jpeg","image/png","image/webp"].includes(file.type)) throw new Error();
      const bitmap = await createImageBitmap(file);
      const canvas = document.createElement("canvas");
      const scale = Math.min(1,1600/Math.max(bitmap.width,bitmap.height));
      canvas.width = Math.max(1,Math.round(bitmap.width*scale));
      canvas.height = Math.max(1,Math.round(bitmap.height*scale));
      canvas.getContext("2d").drawImage(bitmap,0,0,canvas.width,canvas.height);
      bitmap.close();
      const result = canvas.toDataURL("image/webp",.86);
      if (!result.startsWith("data:image/webp;base64,") || result.length > 2800000) throw new Error();
      image = result;
      preview();
      feedback(demo ? "新封面只在预览中显示。" : "新封面将与作品一起发布。");
    } catch { feedback("无法处理封面，请换用 15 MB 以内的 JPG、PNG 或 WebP。",true); }
    finally { lock(false); $("file").value = ""; }
  };

  $("edit").onsubmit = async e => {
    e.preventDefault();
    if (busy) return;
    const work = Object.fromEntries(textKeys.map(key => [key,field(key).value.trim()]));
    work.video = {type:field("type").value, url:field("url").value.trim()};
    const embed = /^<iframe\b[^>]*\bsrc=["']([^"']+)["']/i.exec(work.video.url);
    if (embed) { work.video.url = embed[1]; work.video.type = "iframe"; }
    work.priority = field("priority").valueAsNumber || null;
    work.hidden = field("hidden").checked;
    work.featured = field("featured").checked;
    work.cover = selected;
    if (work.deliveredAt && !/^\d{4}-(0[1-9]|1[0-2])$/.test(work.deliveredAt)) return feedback("交付月份应使用 YYYY-MM 格式。",true);
    if (!work.title) return feedback("请填写作品标题。",true);
    if (!edited && state.works.some(w => w.id === work.id)) return feedback("此标识已被使用。",true);
    if (work.video.url && !/^(https?:\/\/|\/\/|\/?assets\/videos\/)/i.test(work.video.url)) return feedback("请填写有效的视频地址。",true);
    lock(true);
    feedback("正在保存…");
    try {
      let saved;
      if (demo) {
        saved = {...edited,...work};
        if (image) saved.cover = "demo-" + Date.now();
      } else {
        const result = await api({version:state.version, originalId:edited?.id ?? null, work, image:image?.split(",")[1]});
        state.version = result.version;
        saved = result.work;
      }
      if (image) state.thumbs[saved.cover] = image;
      if (edited) state.works[state.works.indexOf(edited)] = saved;
      else state.works.push(saved);
      dirty = false;
      $("editor").close();
      if (edited) render();
      else { navigate("all"); $("cards").querySelector(`[data-id="${saved.id}"]`)?.scrollIntoView({block:"center"}); }
      toast(demo ? "已更新预览，刷新可还原" : "已提交至 GitHub，部署完成后生效");
    } catch (error) { feedback(error.message,true); }
    finally { lock(false); }
  };

  if (demo) {
    $("demoLabel").hidden = false;
    $("role").textContent = "管理员";
    $("logout").hidden = true;
    $("save").textContent = "保存预览";
    $("query").placeholder = "搜索作品或标识";
    document.querySelector(".visit").hidden = true;
    document.querySelectorAll("a").forEach(a => a.onclick = e => {
      e.preventDefault();
      toast("此预览仅展示作品与封面管理，其他功能请在正式站点使用。");
    });
    start();
  } else if (/^#\/(collections|media|assets|workflow)/.test(location.hash)) {
    location.replace("/admin/classic.html" + location.hash);
  } else if (sessionStorage.getItem(sessionKey)) start();
})();
