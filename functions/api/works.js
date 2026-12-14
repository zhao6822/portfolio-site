// Work on a pinned snapshot. Publish the content and optional cover in a single commit.
import { REPO, verifyOwner, ghApi, base64ToUtf8, utf8ToBase64 } from "../../lib/github.js";
import { portfolio } from "../../lib/portfolio.js";

const file = "content/data.json";
const conflict = "仓库已有新提交。请先复制未保存的修改，刷新后再编辑。";
const response = (status, body) => Response.json(body, {status, headers:{"Cache-Control":"private, no-store"}});
const fail = (status, error) => response(status, {error});

async function snapshot(token) {
  const ref = await ghApi(`/repos/${REPO}/git/ref/heads/main`, token);
  const version = ref.json?.object?.sha;
  if (!version) throw new Error("Missing main");
  const source = await ghApi(`/repos/${REPO}/contents/${file}?ref=${version}`, token);
  const data = JSON.parse(base64ToUtf8(source.json.content));
  if (!Array.isArray(data.works) || !Array.isArray(data.categories)) throw new Error("Invalid site data");
  return {version, data};
}

const strings = ["title","category","client","deliveredAt","duration","summary","background"];
function validate(work, data, original) {
  if (!work || typeof work.id !== "string" || !/^[a-zA-Z0-9_-]{1,120}$/.test(work.id)) return "请填写有效的作品标识";
  if (original && work.id !== original.id) return "已有作品不能更改标识";
  if (!original && data.works.some(w => w.id === work.id)) return "作品标识已存在";
  if (strings.some(key => typeof work[key] !== "string") || !work.title.trim()) return "请检查标题与文字字段";
  if (work.category && !data.categories.includes(work.category) && work.category !== original?.category &&
      !data.works.some(w => w.category === work.category)) return "分类不存在";
  if (work.deliveredAt && !/^\d{4}-(0[1-9]|1[0-2])$/.test(work.deliveredAt)) return "交付月份无效";
  if (work.priority !== null && (!Number.isSafeInteger(work.priority) || work.priority < 1)) return "排序值应为正整数";
  if (typeof work.hidden !== "boolean" || typeof work.featured !== "boolean") return "展示状态无效";
  if (!["file","iframe"].includes(work.video?.type) || typeof work.video.url !== "string" ||
      (work.video.url && !/^(https?:\/\/|\/\/|\/?assets\/videos\/)/i.test(work.video.url))) return "请填写视频链接或站内视频路径";
  if (typeof work.cover !== "string" || (work.cover && work.cover !== original?.cover &&
      !data.works.some(w => w.cover === work.cover))) return "请选择已有封面或上传新图片";
}

async function publish(token, version, additions) {
  const result = await ghApi("/graphql", token, {method:"POST", body:{
    query: "mutation Save($input: CreateCommitOnBranchInput!) { createCommitOnBranch(input: $input) { commit { oid } } }",
    variables: {input:{
      branch: {repositoryNameWithOwner:REPO, branchName:"main"},
      expectedHeadOid:version, message:{headline:"content: 更新作品集作品"},
      fileChanges:{additions}
    }}
  }});
  return result.json?.data?.createCommitOnBranch?.commit?.oid;
}

async function handle({request, env}) {
  const token = /^Bearer (.+)$/.exec(request.headers.get("Authorization") || "")?.[1];
  if (!token || !await verifyOwner(token)) return fail(401, "请使用仓库管理员账号登录");
  const {version, data} = await snapshot(token);
  if (request.method === "GET") {
    // Only reuse a deployed thumbnail if it still describes the same source cover.
    const thumbs = Object.create(null);
    try {
      const built = await portfolio(env, new URL(request.url).origin);
      for (const work of built.works) {
        if (work.coverSizes) thumbs[work.cover] = "/" + work.coverSizes.split(" ")[0];
      }
    } catch { /* New deployments may not have previews yet. */ }
    return response(200, {version, works:data.works, categories:data.categories, thumbs});
  }

  if (Number(request.headers.get("Content-Length")) > 3000000) return fail(413, "图片过大");
  const body = await request.json().catch(() => null);
  if (!body) return fail(400, "无法读取提交内容");
  if (body.version !== version) return fail(409, conflict);
  const index = data.works.findIndex(w => w.id === body.originalId);
  if (body.originalId !== null && index < 0) return fail(409, conflict);
  const original = data.works[index];
  const work = body.work;
  const invalid = validate(work, data, original);
  if (invalid) return fail(400, invalid);

  // Never replace the document with a client-supplied copy. Preserve CMS-only and future fields.
  const next = {...original, id:work.id, featured:work.featured, hidden:work.hidden, cover:work.cover,
    video:{...original?.video, type:work.video.type, url:work.video.url}};
  for (const key of strings) next[key] = work[key];
  if (work.priority === null) delete next.priority;
  else next.priority = work.priority;
  const additions = [];
  if (body.image) {
    if (typeof body.image !== "string" || body.image.length > 2800000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(body.image) ||
        body.image.length % 4 || !/^RIFF[\s\S]{4}WEBPVP8/.test(atob(body.image.slice(0,24)))) return fail(400, "封面需为有效的 WebP 图片");
    const path = "assets/uploads/" + crypto.randomUUID() + ".webp";
    additions.push({path,contents:body.image});
    next.cover = "/" + path;
  }
  if (original) data.works[index] = next;
  else data.works.push(next);
  const contents = utf8ToBase64(JSON.stringify(data,null,2) + "\n");
  if (contents.length > 1300000) return fail(413, "数据量过大，请精简作品内容");
  additions.push({path:file,contents});
  const updated = await publish(token, version, additions);
  if (!updated) {
    const ref = await ghApi(`/repos/${REPO}/git/ref/heads/main`,token);
    if (ref.json?.object?.sha && ref.json.object.sha !== version) return fail(409, conflict);
    return fail(502, "GitHub 提交失败，请检查仓库写入权限。");
  }
  return response(200, {version:updated,work:next});
}

async function route(context) {
  try { return await handle(context); }
  catch { return fail(502,"未能确认仓库状态，请稍后刷新核对。"); }
}
export {route as onRequestGet, route as onRequestPost};
