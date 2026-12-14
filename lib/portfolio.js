// Cloudflare Pages Functions 共用。未启用 D1 时保留 GitHub 文件模式。
const encoder = new TextEncoder();
const hex = bytes => Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, "0")).join("");
export async function digest(text) {
  return hex(await crypto.subtle.digest("SHA-256", encoder.encode(text)));
}

export async function asset(env, origin, file) {
  const response = await env.ASSETS.fetch(new URL(file, origin).href);
  if (!response.ok) throw new Error("无法读取构建文件");
  return response;
}

export async function portfolio(env, origin) {
  const source = await (await asset(env, origin, "/assets/js/data.js")).text();
  const match = source.match(/window\.PORTFOLIO_DATA\s*=\s*(\{[\s\S]*\});\s*$/);
  if (!match) throw new Error("作品数据未正确构建");
  return JSON.parse(match[1]);
}

export function useDatabase(env) {
  return env.LINKS_IN_D1 === "1";
}

export async function databaseLinks(env) {
  const { results } = await env.PORTFOLIO_DB.prepare("SELECT * FROM visitor_links ORDER BY createdAt DESC").all();
  return results.map(row => ({ ...row, works: JSON.parse(row.works) }));
}

async function activeLink(env, origin, field, value) {
  let link;
  if (useDatabase(env)) {
    const sql = field === "digest" ? "SELECT * FROM visitor_links WHERE digest = ?" : "SELECT * FROM visitor_links WHERE id = ?";
    link = await env.PORTFOLIO_DB.prepare(sql).bind(value).first();
    if (link) link.works = JSON.parse(link.works);
  } else {
    const data = await (await asset(env, origin, "/access.json")).json();
    link = data.links.find(item => item[field] === value);
  }
  if (!link || !Array.isArray(link.works) || (link.expiresAt && !(Date.parse(link.expiresAt) > Date.now()))) return null;
  return link;
}

const cookie = "__Host-portfolio";
const lifetime = 12 * 3600;
async function signingKey(env) {
  const secret = env.SESSION_SECRET || env.OWNER_KEY || env.GITHUB_CLIENT_SECRET;
  if (!secret) throw new Error("缺少会话签名密钥");
  return crypto.subtle.importKey("raw", encoder.encode("portfolio-session-v1:" + secret),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign","verify"]);
}

export async function login(env, origin, owner, visit) {
  let id;
  if (env.OWNER_KEY && owner === env.OWNER_KEY) id = "owner";
  else if (visit) {
    const link = await activeLink(env, origin, "digest", await digest(visit.trim()));
    if (link) id = link.id;
  }
  if (!id) return null;
  const payload = id + "." + (Date.now() + lifetime * 1000);
  const signature = hex(await crypto.subtle.sign("HMAC", await signingKey(env), encoder.encode(payload)));
  return cookie + "=" + payload + "." + signature + "; Secure; HttpOnly; SameSite=Lax; Path=/; Max-Age=" + lifetime;
}

export async function session(request, env) {
  const pair = (request.headers.get("Cookie") || "").split(/;\s*/).find(p => p.startsWith(cookie + "="));
  if (!pair) return null;
  const [id, expires, signature] = pair.slice(cookie.length + 1).split(".");
  if (!(Number(expires) > Date.now()) || !/^[0-9a-f]{64}$/.test(signature)) return null;
  const bytes = Uint8Array.from(signature.match(/../g), part => parseInt(part,16));
  if (!(await crypto.subtle.verify("HMAC", await signingKey(env), bytes, encoder.encode(id + "." + expires)))) return null;
  return id === "owner" ? { id, works: [] } : activeLink(env, request.url, "id", id);
}

export function restrict(data, link) {
  if (link.works.length) {
    const works = new Map(data.works.map(w => [w.id, w]));
    data.works = link.works.map(id => works.get(id)).filter(Boolean);
    data.categories = [...new Set(data.works.map(w => w.category).filter(Boolean))];
    delete data.profile.showreel;
    data.customOrder = true;
  }
  return data;
}

// 统计允许复制粘贴带入的空白与零宽字符。绝不按顺序选库，也不改变访客鉴权使用的绑定。
export function statsBinding(env) {
  const isDatabase = value => typeof value?.prepare === "function";
  if (isDatabase(env.PORTFOLIO_DB)) return {db:env.PORTFOLIO_DB, status:"exact"};
  if (env.PORTFOLIO_DB !== undefined) return {status:"wrongType"};
  const names = Object.keys(env).filter(key =>
    key.replace(/[\s\u200B-\u200D\u2060]/gu, "") === "PORTFOLIO_DB" && isDatabase(env[key])
  );
  if (names.length === 1) return {db:env[names[0]], status:"normalized"};
  const hasD1 = Object.values(env).some(value => isDatabase(value) && typeof value.batch === "function");
  return {status: names.length || hasD1 ? "misnamed" : "missing"};
}

// 新绑定的 D1 可能为空。只在统计表缺失时建表，正常读写不额外执行 SQL。
async function withTotals(db, operation) {
  try {
    return await operation();
  } catch (error) {
    if (!/no such table: (?:main\.)?view_totals\b/i.test(error.message)) throw error;
    await db.prepare(
      "CREATE TABLE IF NOT EXISTS view_totals (" +
      "link_id TEXT NOT NULL, work_id TEXT NOT NULL, total INTEGER NOT NULL DEFAULT 0, " +
      "PRIMARY KEY (link_id, work_id))"
    ).run();
    return operation();
  }
}

export async function readTotals(db) {
  const rows = await withTotals(db, () =>
    db.prepare("SELECT link_id, work_id, total FROM view_totals").all()
  );
  return rows.results;
}

export async function record(env, link, workId) {
  if (link.id === "owner") return;
  const {db} = statsBinding(env);
  if (!db) return;
  await withTotals(db, () => db.prepare(
    "INSERT INTO view_totals(link_id, work_id, total) VALUES(?,?,1) ON CONFLICT(link_id, work_id) DO UPDATE SET total=total+1"
  ).bind(link.id, workId).run());
}
