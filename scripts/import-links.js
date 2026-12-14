// 首次切换到 D1 前导出一次。输出仅含访问码摘要，不含明文。
const { links } = require("../access.json");
function quote(value) {
  return value == null ? "NULL" : "'" + String(value).replaceAll("'", "''") + "'";
}
for (const link of links) {
  const fields = [link.id,link.digest,link.label,JSON.stringify(link.works),link.createdAt,link.expiresAt];
  console.log("INSERT OR IGNORE INTO visitor_links (id,digest,label,works,createdAt,expiresAt) VALUES (" + fields.map(quote).join(",") + ");");
}
