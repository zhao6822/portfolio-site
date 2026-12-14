// 在独立目录执行构建，仅复制网站需要的公开文件。Pages Functions 仍由根目录 functions/ 加载。
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const root = path.resolve(__dirname,"..");
const stage = fs.mkdtempSync(path.join(require("node:os").tmpdir(),"portfolio-build-"));
const output = path.join(root,"dist");
const files = ["about.html","project.html","timeline.html","index.html","access.json","assets","admin","favicon.ico"];
try {
  for (const name of [...files,"content","build.js"]) {
    fs.cpSync(path.join(root,name),path.join(stage,name),{recursive:true});
  }
  execFileSync(process.execPath,["build.js"],{cwd:stage,stdio:"inherit"});
  if (fs.existsSync(output)) {
    if (!fs.existsSync(path.join(output,".portfolio-build"))) throw new Error("dist 已存在，请先检查其内容");
    fs.rmSync(output,{recursive:true});
  }
  fs.mkdirSync(output);
  fs.writeFileSync(path.join(output,".portfolio-build"),"");
  for (const name of files) fs.cpSync(path.join(stage,name),path.join(output,name),{recursive:true});
} finally {
  fs.rmSync(stage,{recursive:true,force:true});
}
