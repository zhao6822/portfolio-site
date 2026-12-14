// Make a private, self-contained review copy outside the deployed site. Never bundle live video links.
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname,"..");
const out = path.resolve(process.argv[2] || path.join(require("node:os").tmpdir(),"studio-preview.html"));
if (out.startsWith(root + path.sep)) throw Error("请把预览文件放在仓库外");
const read = file => fs.readFileSync(path.join(root,file),"utf8");
const source = read("assets/js/data.js").match(/window\.PORTFOLIO_DATA\s*=\s*(\{[\s\S]*\});\s*$/);
if (!source) throw Error("请先执行 node build.js");
const {works, categories} = JSON.parse(source[1]);
const thumbs = Object.create(null);
const visible = works.map(({id,title,category,cover,coverSizes,deliveredAt,priority,featured,duration}) => {
  const src = (coverSizes?.split(" ")[0] || cover || "").replace(/^\//,"");
  const local = /^assets\/(previews|uploads|covers)\/[^/\\]+\.(webp|png|jpe?g)$/i.exec(src);
  if (local && fs.existsSync(path.join(root,src))) {
    const type = local[2].toLowerCase().replace("jpg","jpeg");
    thumbs[cover] = "data:image/" + type + ";base64," + fs.readFileSync(path.join(root,src)).toString("base64");
  } else cover = "";
  return {id,title,category,cover,deliveredAt,priority,featured,duration};
});
const payload = JSON.stringify({works:visible,categories,thumbs}).replace(/</g,"\\u003c");
fs.writeFileSync(out,read("admin/index.html")
  .replace('<link rel="stylesheet" href="/admin/studio.css">', () => "<style>" + read("admin/studio.css") + "</style>")
  .replace('<script src="/admin/studio.js"></script>', () => "<script>window.STUDIO_PREVIEW=" + payload + ";\n" + read("admin/studio.js") + "</script>"));
console.log(out);
