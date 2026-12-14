import { login, session, portfolio, restrict, record } from "../lib/portfolio.js";
import { protectVideos } from "../lib/cos.js";

const privateHeaders = {
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "SAMEORIGIN"
};
const assets = /^\/(assets\/(css\/style\.css|js\/(site|player)\.js|(?:images|covers|uploads|previews)\/[^/]+\.(?:png|jpe?g|gif|webp|avif|svg))|favicon\.ico)$/i;

export async function onRequest(context) {
  const { request, env, next } = context;
  const url = new URL(request.url);
  let path;
  try {
    path = decodeURIComponent(url.pathname);
  } catch {
    return new Response(null, { status: 400 });
  }
  if (/\.json\/*$/i.test(path)) return new Response(null, { status: 404, headers: privateHeaders });
  if (path.startsWith("/api/") || path === "/admin" || path.startsWith("/admin/") || assets.test(path)) {
    return next();
  }
  // 只允许发布页面、受控数据与本地视频。构建脚本、源码和旧后台备份不参与分发。
  if (!/^\/(?:index|about|timeline|project)?(?:\.html)?\/?$/.test(path) &&
      !/^\/assets\/videos\/[^/]+\.(mp4|webm|ogv)$/i.test(path) && path !== "/assets/js/data.js") {
    return new Response(null, { status: 404, headers: privateHeaders });
  }
  try {
    const form = request.method === "POST" ? await request.formData() : null;
    const visit = form ? String(form.get("visit") || "") : url.searchParams.get("visit");
    const owner = url.searchParams.get("owner");
    if (form || visit !== null || owner !== null) {
      const cookie = await login(env, url.origin, owner, visit);
      if (!cookie) return gate(url, true, false);
      url.searchParams.delete("visit");
      url.searchParams.delete("owner");
      if (form && form.has("id")) url.searchParams.set("id", form.get("id"));
      return new Response(null, { status: 303, headers: { ...privateHeaders, "Set-Cookie": cookie, Location: url.href } });
    }
    const link = await session(request, env);
    if (!link) {
      const bot = /MicroMessenger|wechat|facebookexternalhit|Twitterbot|LinkedInBot|slackbot|Discordbot|WhatsApp|TelegramBot|QQSpider|MQQBrowser/i.test(request.headers.get("User-Agent") || "");
      return gate(url, false, bot);
    }
    if (path === "/assets/js/data.js") {
      const data = restrict(await portfolio(env, url.origin), link);
      await protectVideos(data, env);
      data.tracking = Boolean(env.PORTFOLIO_DB && link.id !== "owner");
      return new Response("window.PORTFOLIO_DATA = " + JSON.stringify(data) + ";", {
        headers: { ...privateHeaders, "Content-Type": "application/javascript; charset=utf-8" }
      });
    }
    if (path.startsWith("/assets/videos/") && link.works.length) {
      const data = restrict(await portfolio(env, url.origin), link);
      if (!data.works.some(w => w.video?.url && new URL(w.video.url, url.origin).pathname === url.pathname)) {
        return new Response(null, { status: 403, headers: privateHeaders });
      }
    }
    const response = await next();
    if (response.ok && request.method === "GET" && response.headers.get("Content-Type")?.includes("text/html") && env.PORTFOLIO_DB) {
      context.waitUntil(record(env, link, "").catch(() => console.warn("访问统计写入失败")));
    }
    const secured = new Response(response.body, response);
    for (const [key, value] of Object.entries(privateHeaders)) secured.headers.set(key, value);
    return secured;
  } catch {
    return new Response("服务暂时不可用，请稍后重试。", { status: 503, headers: privateHeaders });
  }
}

function gate(url, failed, bot) {
  const id = url.searchParams.get("id");
  const project = id && /^[a-zA-Z0-9_-]+$/.test(id) ? '<input type="hidden" name="id" value="' + id + '">' : "";
  return new Response(`<!doctype html><html lang="zh-CN"><head>
    <meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>访客入口 · 赵鹏</title><meta name="robots" content="noindex">
    <meta property="og:title" content="赵鹏 · 作品集"><meta property="og:description" content="视频剪辑与 AI 影像作品">
    <meta property="og:image" content="${url.origin}/assets/images/og-cover.png">
    <link rel="stylesheet" href="/assets/css/style.css"></head>
    <body class="gate"><main><div class="eyebrow">赵鹏 · 作品集</div><h1>访客入口</h1>
    <form method="post" action="${url.pathname}">${project}
    <label for="visit">请输入收到的访问码</label><input id="visit" name="visit" required autocomplete="off" maxlength="128" autofocus>
    ${failed ? '<p role="alert">访问码无效或已过期，请联系站点主人。</p>' : ""}
    <button class="btn btn-primary">进入作品集 →</button></form></main></body></html>`, {
    status: bot ? 200 : 403, headers: { ...privateHeaders, "Content-Type": "text/html; charset=utf-8" }
  });
}
