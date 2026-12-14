export const REPO = "zhao6822/portfolio-site"; // 仓库 owner/name，与 admin/config.yml 一致

/* ---------- 工具：UTF-8 安全 base64 ---------- */
export function base64ToUtf8(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder("utf-8").decode(bytes);
}

export function utf8ToBase64(text) {
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

/* ---------- GitHub API 封装 ---------- */
export async function ghApi(path, token, options) {
  const resp = await fetch("https://api.github.com" + path, {
    method: options && options.method ? options.method : "GET",
    headers: {
      Authorization: "Bearer " + token,
      Accept: "application/vnd.github+json",
      "User-Agent": "portfolio-site-links-manager",
      ...(options && options.body ? { "Content-Type": "application/json" } : {})
    },
    body: options && options.body ? JSON.stringify(options.body) : undefined
  });
  const text = await resp.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch (err) {
    json = null;
  }
  return { status: resp.status, json };
}

/* 校验 token：必须有效且属于仓库 owner */
export async function verifyOwner(token) {
  const { status, json } = await ghApi("/user", token);
  if (status !== 200 || !json || !json.login) return false;
  const owner = REPO.split("/")[0];
  return String(json.login).toLowerCase() === String(owner).toLowerCase();
}
