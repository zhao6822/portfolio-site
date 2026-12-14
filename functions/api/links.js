import { REPO, verifyOwner, ghApi, base64ToUtf8, utf8ToBase64 } from "../../lib/github.js";
import { digest, portfolio, useDatabase, databaseLinks, readTotals, statsBinding } from "../../lib/portfolio.js";

const DATA_PATH = "access.json";
const BRANCH = "main";

/* 读取权限文件：返回 { sha, data } */
async function fetchDataFile(token) {
  const { status, json } = await ghApi(
    "/repos/" + REPO + "/contents/" + DATA_PATH + "?ref=" + BRANCH,
    token
  );
  if (status !== 200 || !json || !json.content) {
    throw new Error("读取 access.json 失败（HTTP " + status + "），请稍后重试");
  }
  let data;
  try {
    data = JSON.parse(base64ToUtf8(json.content));
  } catch (err) {
    throw new Error("access.json 解析失败：文件可能被手动编辑损坏");
  }
  return { sha: json.sha, data: data };
}

/* 仅更新本次读取的版本。若 CMS 已提交新内容，让用户刷新后再操作。 */
async function saveDataFile(token, sha, data, message) {
  const resp = await ghApi("/repos/" + REPO + "/contents/" + DATA_PATH, token, {
    method: "PUT",
    body: {
      message,
      content: utf8ToBase64(JSON.stringify(data, null, 2) + "\n"),
      sha,
      branch: BRANCH
    }
  });
  if (resp.status === 409) {
    const error = new Error("内容已被其他操作更新，请刷新列表后重试。");
    error.status = 409;
    throw error;
  }
  if (resp.status !== 200 && resp.status !== 201) {
    const msg = resp.json && resp.json.message ? resp.json.message : "未知错误";
    throw new Error("提交推送失败（HTTP " + resp.status + "）：" + msg);
  }
  return resp.json && resp.json.commit ? resp.json.commit.sha : "";
}

function json(status, result) {
  return Response.json(result, { status, headers: { "Cache-Control": "no-store" } });
}

async function handle({request, env}) {
  const auth = request.headers.get("Authorization") || "";
  const token = auth.startsWith("Bearer ") && auth.slice(7).trim();
  if (!token || !(await verifyOwner(token))) return json(401, { error: "请使用仓库管理员账号登录" });
  const db = useDatabase(env);
  const origin = new URL(request.url).origin;
  const file = db ? null : await fetchDataFile(token);
  const links = db ? await databaseLinks(env) : file.data.links;
  if (!Array.isArray(links)) throw new Error("访客配置格式无效");
  const site = await portfolio(env, origin);
  const works = site.works.map(({id,title}) => ({id,title}));
  if (request.method === "GET") {
    let stats = null;
    let statsError = false;
    const binding = statsBinding(env);
    if (binding.db) {
      try { stats = await readTotals(binding.db); }
      catch { statsError = true; }
    }
    return json(200, { ok:true, db, stats, statsError, statsBinding:binding.status, works, upload: Boolean(env.COS_HOST && env.COS_SECRET_ID && env.COS_SECRET_KEY),
      links: links.map(({digest, ...info}) => info) });
  }
  const body = await request.json();
  let code;
  if (body.action === "revoke") {
    const index = links.findIndex(l => l.id === body.id);
    if (index < 0) return json(404, { error: "该链接已失效" });
    if (db) await env.PORTFOLIO_DB.prepare("DELETE FROM visitor_links WHERE id=?").bind(body.id).run();
    else links.splice(index, 1);
  } else if (body.action === "generate" || body.action === "custom") {
    const days = Number(body.days || 0);
    if (!Number.isInteger(days) || days < 0 || days > 365) return json(400, {error:"有效期应在 0 至 365 天之间"});
    const ids = body.works || [];
    if (!Array.isArray(ids) || ids.some(id => !works.some(w => w.id === id)) || new Set(ids).size !== ids.length) {
      return json(400, {error:"请检查所选作品"});
    }
    code = body.action === "custom" ? String(body.code || "").trim().toUpperCase() :
      crypto.randomUUID().replaceAll("-", "").toUpperCase();
    if (!/^[A-Z0-9]{8,32}$/.test(code)) return json(400, {error:"自定义码需要 8 至 32 位字母或数字"});
    const hash = await digest(code);
    if (links.some(l => l.digest === hash)) return json(409, {error:"已使用该访问码，请更换"});
    const link = {
      id: crypto.randomUUID(), digest:hash, label:String(body.label || "").trim().slice(0,48) || "访客",
      createdAt:new Date().toISOString(), expiresAt:days ? new Date(Date.now()+days*86400000).toISOString() : null, works:ids
    };
    if (db) {
      await env.PORTFOLIO_DB.prepare("INSERT INTO visitor_links (id,digest,label,works,createdAt,expiresAt) VALUES(?,?,?,?,?,?)")
        .bind(link.id, link.digest, link.label, JSON.stringify(ids), link.createdAt, link.expiresAt).run();
    } else links.unshift(link);
  } else return json(400, {error:"未知操作"});
  if (!db) await saveDataFile(token, file.sha, {links}, "chore(access): 更新访客权限");
  return json(200, {ok:true, url:code ? origin + "/?visit=" + code : undefined});
}

export async function onRequestGet(context) {
  try { return await handle(context); }
  catch (err) {
    if (err.status === 409) return json(409, {error:err.message});
    return json(500, {error:"无法处理访客设置，请检查 GitHub 连接及数据库配置"});
  }
}
export const onRequestPost = onRequestGet;
