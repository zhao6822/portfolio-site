import test from "node:test";
import assert from "node:assert/strict";
import {onRequestGet, onRequestPost} from "../functions/api/works.js";

const work = {
  id:"short", title:"短片", category:"短剧", featured:true, hidden:false,
  priority:1, deliveredAt:"2026-04", duration:"1:30", client:"", summary:"", background:"",
  video:{type:"file",url:"https://example.test/a.mp4"},cover:"/assets/uploads/demo.png"
};
const data = {
  works:[{...work,roles:["剪辑"],video:{...work.video,extra:1}}, {...work,id:"other",hidden:true}],
  categories:["短剧"], share:{title:"测试"}, profile:{name:"测试"}, future:{unknown:true}
};
const version = "a".repeat(40);
const change = {version,originalId:work.id,work:{...work,title:"新版短片",priority:null}};
const env = {ASSETS:{fetch:async () => new Response("window.PORTFOLIO_DATA = " +
  JSON.stringify({works:[{...work,coverSizes:"assets/previews/demo.webp 480w"}]}) + ";")}};
function request(body, auth = true) {
  const headers = auth ? {Authorization:"Bearer test"} : {};
  const req = new Request("https://studio.test/api/works", {
    method:body ? "POST":"GET", headers, body:JSON.stringify(body)
  });
  return (body ? onRequestPost : onRequestGet)({request:req,env});
}
function mockGithub(t, {owner=true, race=false} = {}) {
  const commits = [];
  t.mock.method(globalThis,"fetch",async (url, options) => {
    assert.equal(options.headers.Authorization,"Bearer test");
    if (url.endsWith("/user")) return Response.json({login:owner ? "zhao6822" : "other"});
    if (url.endsWith("/git/ref/heads/main")) return Response.json({object:{sha:race && commits.length ? "new" : version}});
    if (url.endsWith("/contents/content/data.json?ref="+version)) {
      return Response.json({content:Buffer.from(JSON.stringify(data)).toString("base64")});
    }
    assert.equal(url,"https://api.github.com/graphql");
    assert.equal(options.method,"POST");
    commits.push(JSON.parse(options.body).variables.input);
    if (race) return Response.json({errors:[{message:"head changed"}]});
    return Response.json({data:{createCommitOnBranch:{commit:{oid:"new"}}}});
  });
  return commits;
}

test("只有仓库管理员可以读写作品，未授权时不读取仓库", async t => {
  mockGithub(t,{owner:false});
  assert.equal((await request(undefined,false)).status,401);
  assert.equal((await request(change,false)).status,401);
  assert.equal(fetch.mock.calls.length,0);
  assert.equal((await request()).status,401);
  assert.equal((await request(change)).status,401);
  assert.ok(fetch.mock.calls.every(call => call.arguments[0].endsWith("/user")));
});
test("作品库从主分支读取隐藏作品，仅返回管理界面需要的数据", async t => {
  mockGithub(t);
  const res = await request();
  assert.match(res.headers.get("cache-control"),/no-store/);
  const payload = await res.json();
  assert.deepEqual(payload.works,data.works);
  assert.equal(payload.version,version);
  assert.equal(payload.profile,undefined);
  assert.equal(payload.thumbs[work.cover],"/assets/previews/demo.webp");
});
test("保存单件作品与封面只创建一次提交，保留其他作品和高级字段", async t => {
  const commits = mockGithub(t);
  const image = "UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA"; // 1×1 WebP
  const res = await request({...change,image,work:{...change.work,roles:["不应写入"]}});
  assert.equal(res.status,200);
  const result = await res.json();
  assert.equal(result.version,"new");
  assert.equal(commits.length,1);
  const input = commits[0];
  assert.equal(input.expectedHeadOid,version);
  assert.deepEqual(input.branch,{repositoryNameWithOwner:"zhao6822/portfolio-site",branchName:"main"});
  const [cover,file] = input.fileChanges.additions;
  assert.match(cover.path,/^assets\/uploads\/[a-f\d-]+\.webp$/);
  assert.equal(cover.contents,image);
  assert.equal(file.path,"content/data.json");
  const next = JSON.parse(Buffer.from(file.contents,"base64"));
  const expected = structuredClone(data);
  delete expected.works[0].priority;
  expected.works[0].title = change.work.title;
  expected.works[0].cover = "/" + cover.path;
  assert.deepEqual(next,expected);
  assert.deepEqual(result.work,expected.works[0]);
});
test("新增作品校验标识、视频、分类、封面、日期和排序值", async t => {
  const commits = mockGithub(t);
  const create = {...change,originalId:null};
  assert.equal((await request(create)).status,400);
  for (const invalid of [{id:"renamed"},{title:" "},{priority:-2},{category:"无效"},
    {deliveredAt:"2026-13"},{video:{type:"file",url:"bad"}},{cover:"/new.png"}]) {
    assert.equal((await request({...change,work:{...work,...invalid}})).status,400);
  }
  assert.equal((await request({...change,image:"abcd"})).status,400);
  assert.equal(commits.length,0);
  const res = await request({...create,work:{...work,id:"new-film"}});
  assert.equal(res.status,200);
  const next = JSON.parse(Buffer.from(commits[0].fileChanges.additions[0].contents,"base64"));
  assert.deepEqual(next.works,[...data.works,{...work,id:"new-film"}]);
});
test("发现旧版本或提交时主分支变化均返回冲突，不自动覆盖", async t => {
  const commits = mockGithub(t,{race:true});
  assert.equal((await request({...change,version:"old"})).status,409);
  assert.equal(commits.length,0);
  assert.equal((await request(change)).status,409);
  assert.equal(commits.length,1);
});
