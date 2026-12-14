// 腾讯云 COS XML API 使用 q-sign-algorithm=sha1。仅服务端持有密钥。
const encoder = new TextEncoder();
const hex = bytes => Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, "0")).join("");
async function hmac(secret, text) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), {name:"HMAC",hash:"SHA-1"}, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", key, encoder.encode(text)));
}

export async function sign(env, method, pathname) {
  const host = env.COS_HOST;
  if (!/^[a-z0-9-]+\.cos\.[a-z0-9-]+\.myqcloud\.com$/.test(host) || !env.COS_SECRET_ID || !env.COS_SECRET_KEY) {
    throw new Error("COS 配置不完整");
  }
  const now = Math.floor(Date.now()/1000);
  const time = (now - 60) + ";" + (now + (method === "put" ? 900 : 7200));
  const input = [method,decodeURIComponent(pathname),"","host="+host,""].join("\n");
  const sha = hex(await crypto.subtle.digest("SHA-1", encoder.encode(input)));
  const signature = await hmac(await hmac(env.COS_SECRET_KEY,time), "sha1\n"+time+"\n"+sha+"\n");
  const url = new URL("https://" + host + pathname);
  url.search = new URLSearchParams({
    "q-sign-algorithm":"sha1","q-ak":env.COS_SECRET_ID,"q-sign-time":time,"q-key-time":time,
    "q-header-list":"host","q-url-param-list":"","q-signature":signature
  });
  return url.href;
}

export async function protectVideos(data, env) {
  if (!env.COS_HOST) return;
  await Promise.all(data.works.concat(data.profile.showreel || []).map(async work => {
    if (work.video?.type !== "file" || !/^https:\/\//i.test(work.video.url)) return;
    const url = new URL(work.video.url);
    if (url.hostname === env.COS_HOST) work.video.url = await sign(env,"get",url.pathname);
  }));
}
