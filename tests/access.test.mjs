// Node 22.12+，运行 node --test tests/access.test.mjs，无需真实 GitHub 凭据。
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { onRequest } from "../functions/_middleware.js";
import { onRequestGet, onRequestPost } from "../functions/api/links.js";
import { onRequestGet as callback } from "../functions/api/callback.js";

import { digest, readTotals, record, statsBinding } from "../lib/portfolio.js";
import { onRequestPost as play } from "../functions/api/plays.js";
import { DatabaseSync } from "node:sqlite";

test("构建隔离权限文件、隐藏下架作品，拒绝重复 ID", t => {
  const dir = mkdtempSync(join(tmpdir(), "portfolio-test-"));
  t.after(() => rmSync(dir,{recursive:true,force:true}));
  mkdirSync(join(dir, "content"));
  copyFileSync(new URL("../build.js", import.meta.url), join(dir, "build.js"));
  writeFileSync(join(dir, "access.json"), '{"links":[]}');
  function build(works) {
    const data = { profile: {}, categories: [], works, site: {ownerNote:"not for visitors"} };
    writeFileSync(join(dir, "content/data.json"), JSON.stringify(data));
    execFileSync(process.execPath, ["build.js"], { cwd: dir, stdio:"pipe" });
  }
  build([{id:"demo",cover:"cover.png"},{id:"draft",hidden:true}]);
  const window = {};
  runInNewContext(readFileSync(join(dir,"assets/js/data.js"),"utf8"),{window});
  assert.deepEqual(Array.from(window.PORTFOLIO_DATA.works,w=>w.id),["demo"]);
  assert.equal("site" in window.PORTFOLIO_DATA,false);
  assert.equal(readFileSync(join(dir,"access.json"),"utf8"),'{"links":[]}');
  assert.throws(()=>build([{id:"duplicate"},{id:"duplicate"}]));
});

const origin = "https://portfolio.test";
const link = {id:"demo",digest:await digest("SAMPLECODE"),works:["two","one"]};
function environment() {
  return {
    OWNER_KEY:"test",
    ASSETS:{fetch:async url => {
      if (url === origin+"/access.json") return Response.json({links:[link]});
      assert.equal(url,origin+"/assets/js/data.js");
      const data = {profile:{showreel:{}},works:["one","two","three"].map(id=>({id,title:id}))};
      return new Response("window.PORTFOLIO_DATA = "+JSON.stringify(data)+";");
    }}
  };
}

function visit(env,path,cookie="") {
  return onRequest({request:new Request(origin+path,{headers:{cookie}}),env,
    next:()=>new Response("OK"), waitUntil:()=>{}});
}

test("会话保留作品 ID、清理凭据并按授权顺序返回数据，撤销后已登录访客失效", async () => {
  const env=environment();
  const login=await visit(env,"/project.html?id=demo&visit=SAMPLECODE");
  assert.equal(login.status,303);
  assert.equal(login.headers.get("location"),origin+"/project.html?id=demo");
  const cookie=login.headers.get("set-cookie");
  assert.match(cookie,/HttpOnly/);
  assert.ok(!cookie.includes("SAMPLECODE"));
  const data=await visit(env,"/assets/js/data.js",cookie);
  assert.match(data.headers.get("cache-control"),/no-store/);
  const window={};
  runInNewContext(await data.text(),{window});
  assert.deepEqual(Array.from(window.PORTFOLIO_DATA.works,w=>w.id),["two","one"]);
  assert.ok(!window.PORTFOLIO_DATA.profile.showreel);
  for (const path of ["/access.json","/content/data.json","/build.js"]) {
    assert.equal((await visit(env,path,cookie)).status,404);
  }
  assert.equal((await visit(env,"/assets/js/data.js")).status,403);
  const form = await visit(env,"/project.html?id=demo");
  assert.match(await form.text(),/name="id" value="demo"/);
  env.ASSETS.fetch = async () => Response.json({links:[]});
  assert.equal((await visit(env,"/",cookie)).status,403);
  assert.equal((await visit(env,"/?visit=SAMPLECODE")).status,403);
});

test("管理员会话、无效会话、过期链接",async()=>{
  const env=environment();
  const login=await visit(env,"/?owner=test");
  const cookie=login.headers.get("set-cookie");
  assert.equal((await visit(env,"/",cookie)).status,200);
  assert.equal((await visit(env,"/",cookie.replace("owner","other"))).status,403);
  env.ASSETS.fetch=async()=>Response.json({links:[{...link,expiresAt:"2000-01-01"}]});
  assert.equal((await visit(env,"/?visit=SAMPLECODE")).status,403);
});

function testBinding(db) {
  return {
    prepare(sql) {
      const stmt=db.prepare(sql);
      let args=[];
      return {bind(...values){args=values;return this;}, first:()=>stmt.get(...args),
        all:()=>({results:stmt.all(...args)}),run:()=>stmt.run(...args)};
    }
  };
}

test("统计仅兼容唯一的空白变体，其他库和同名文本变量不能被误用", async t => {
  const db=new DatabaseSync(":memory:");
  t.after(()=>db.close());
  const binding=testBinding(db);
  const other={prepare(){ throw Error("不应读写其他库"); },batch(){}};
  const env={...environment(), OTHER:other, "  \u200bPORTFOLIO_DB ":binding};
  assert.equal(statsBinding(env).status,"normalized");
  const login=await visit(env,"/?visit=SAMPLECODE");
  const page=await visit(env,"/assets/js/data.js",login.headers.get("set-cookie"));
  assert.match(await page.text(),/"tracking":true/);
  await record(env,link,"two");
  assert.equal((await readTotals(binding))[0].total,1);
  assert.equal(statsBinding({...env,PORTFOLIO_DB:other}).db,other);
  assert.deepEqual(statsBinding({...env,PORTFOLIO_DB:"x"}),{status:"wrongType"});
  assert.deepEqual(statsBinding({...env,"PORTFOLIO_DB ":other}),{status:"misnamed"});
  assert.deepEqual(statsBinding({OTHER:other}),{status:"misnamed"});
  assert.deepEqual(statsBinding({}),{status:"missing"});
});

test("D1 只存统计时，首次读写均能建表，原文件链接仍然可用", async t => {
  for (const readFirst of [true,false]) {
    const db=new DatabaseSync(":memory:");
    t.after(()=>db.close());
    const env={...environment(), PORTFOLIO_DB:testBinding(db)};
    if (readFirst) assert.deepEqual(await readTotals(env.PORTFOLIO_DB),[]);
    const login=await visit(env,"/?visit=SAMPLECODE");
    assert.equal(login.status,303);
    const cookie=login.headers.get("set-cookie");
    const page=await visit(env,"/assets/js/data.js",cookie);
    assert.match(await page.text(), /"tracking":true/);
    await record(env,link,"");
    await record(env,link,"two");
    await record(env,link,"two");
    await record(env,{id:"owner"},"");
    const rows=await readTotals(env.PORTFOLIO_DB);
    assert.equal(rows.length,2);
    assert.equal(rows.find(row=>row.work_id==="").total,1);
    assert.equal(rows.find(row=>row.work_id==="two").total,2);
    assert.equal(db.prepare("SELECT name FROM sqlite_master WHERE name='visitor_links'").get(),undefined);
  }
});

test("统计读取异常仍可管理原文件链接，不重试其他数据库错误", async t => {
  const env=environment();
  let attempts=0;
  env.PORTFOLIO_DB={prepare(){ attempts++; throw Error("database unavailable"); }};
  t.mock.method(globalThis,"fetch",async url=>url.endsWith("/user")
    ? Response.json({login:"zhao6822"})
    : Response.json({sha:"test",content:btoa(JSON.stringify({links:[link]}))}));
  const request=new Request(origin+"/api/links",{headers:{Authorization:"Bearer test"}});
  const result=await (await onRequestGet({request,env})).json();
  assert.equal(result.ok,true);
  assert.equal(result.statsError,true);
  assert.equal(result.stats,null);
  assert.equal(result.links[0].id,link.id);
  assert.equal(attempts,1);
});

test("D1 模式生成、统计、收回，未授权视频不记数", async t => {
  const db=new DatabaseSync(":memory:");
  t.after(()=>db.close());
  db.exec(readFileSync(new URL("../migrations/0001.sql",import.meta.url),"utf8"));
  const env={...environment(),LINKS_IN_D1:"1",PORTFOLIO_DB:testBinding(db)};
  t.mock.method(globalThis,"fetch",async url=>{
    assert.equal(url,"https://api.github.com/user");
    return Response.json({login:"zhao6822"});
  });
  function admin(body) {
    const request=new Request(origin+"/api/links",{method:"POST",headers:{Authorization:"Bearer test"},body:JSON.stringify(body)});
    return onRequestPost({env,request});
  }
  const res=await admin({action:"generate",days:7,works:["two"]});
  const url=new URL((await res.json()).url);
  const login=await visit(env,url.pathname+url.search);
  const cookie=login.headers.get("set-cookie");
  function track(body) {
    return play({env,request:new Request(origin+"/api/plays",{method:"POST",headers:{origin,cookie},body})});
  }
  assert.equal((await track("one")).status,404);
  assert.equal((await track("two")).status,204);
  assert.equal(db.prepare("SELECT total FROM view_totals").get().total,1);
  assert.equal((await admin({action:"revoke",id:db.prepare("SELECT id FROM visitor_links").get().id})).status,200);
  assert.equal((await visit(env,"/",cookie)).status,403);
});

test("后台只提交读取时的版本，冲突时不覆盖新内容，提交标题不含访客码", async t => {
  const writes = [];
  let reads = 0;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    if (url.endsWith("/user")) return Response.json({ login: "zhao6822" });
    if (options.method === "GET") return Response.json({ sha: "rev" + ++reads, content: btoa(JSON.stringify({links:[]})) });
    writes.push(JSON.parse(options.body));
    return Response.json({}, { status: 409 });
  });
  const request = new Request(origin + "/api/links", {
    method: "POST", headers: { Authorization: "Bearer test" },
    body: JSON.stringify({ action: "custom", code: "SAMPLECODE" })
  });
  const response = await onRequestPost({ request, env:environment() });
  assert.equal(response.status, 409);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].sha, "rev1");
  assert.ok(!writes[0].message.includes("SAMPLECODE"));
});

test("OAuth 回调只向同源的原始窗口交付登录结果", async t => {
  t.mock.method(globalThis, "fetch", async () => Response.json({ access_token: "test-only" }));
  const result = await callback({
    request: new Request(origin + "/api/callback?code=test&state=sample", {
      headers: { Cookie: "decap_oauth_state=sample" }
    }),
    env: { GITHUB_CLIENT_ID: "test", GITHUB_CLIENT_SECRET: "test" }
  });
  assert.equal(result.status, 200);
  const messages = [];
  const opener = { postMessage: (...args) => messages.push(args) };
  let receive;
  const window = {
    location: { origin }, opener,
    addEventListener: (_, listener) => { receive = listener; },
    removeEventListener() {}
  };
  const script = (await result.text()).split("<script>")[1].split("</script>")[0];
  runInNewContext(script, { window, setTimeout() {} });
  const event = { source: opener, origin, data: "authorizing:github" };
  receive({ ...event, origin: "https://other.test" });
  receive({ ...event, source: {} });
  assert.deepEqual(messages, [["authorizing:github", origin]]);
  receive(event);
  assert.match(messages[1][0], /^authorization:github:success:/);
  assert.equal(messages[1][1], origin);
});
