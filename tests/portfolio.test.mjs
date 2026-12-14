import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { sign, protectVideos } from "../lib/cos.js";
import { onRequestPost } from "../functions/api/links.js";
import { digest } from "../lib/portfolio.js";

test("访问配置只含摘要，前端清单、作品及所有本地封面一致", () => {
  const source = JSON.parse(readFileSync("content/data.json"));
  const access = JSON.parse(readFileSync("access.json"));
  assert.ok(!source.site && !access.accessCodes);
  for (const link of access.links) {
    assert.equal(link.digest.length,64);
    assert.ok(!link.code && !link.url);
  }
  const window = {};
  runInNewContext(readFileSync("assets/js/data.js","utf8"), {window});
  const data = window.PORTFOLIO_DATA;
  assert.ok(!data.site);
  assert.deepEqual(Array.from(data.works,w=>w.id),source.works.filter(w=>!w.hidden).map(w=>w.id));
  for (const w of data.works) {
    if (!/^https?:/.test(w.cover)) assert.ok(existsSync(w.cover.replace(/^\//,"")),w.id);
    if (w.coverSizes) for (const s of w.coverSizes.split(", ")) assert.ok(existsSync(s.split(" ")[0]));
  }
});

test("COS 按指定域名签名，不向第三方发送云密钥", async () => {
  const env = {COS_SECRET_ID:"example",COS_SECRET_KEY:"local-only",COS_HOST:"example-0000.cos.ap-chengdu.myqcloud.com"};
  const url = "https://" + env.COS_HOST + "/demo.mp4";
  const data = {profile:{},works:[{video:{type:"file",url}},{video:{type:"file",url:"https://other.test/demo.mp4"}}]};
  await protectVideos(data,env);
  const signed = new URL(data.works[0].video.url);
  assert.equal(signed.origin+signed.pathname,url);
  assert.ok(signed.searchParams.has("q-signature"));
  assert.ok(!signed.href.includes(env.COS_SECRET_KEY));
  assert.equal(data.works[1].video.url,"https://other.test/demo.mp4");
  await assert.rejects(()=>sign({...env,COS_HOST:"other.test"},"put","/demo.mp4"));
});

test("文件模式只写入所选顺序和摘要，收回最后一个链接时写入空列表", async t => {
  let file={links:[]};
  const env={ASSETS:{fetch:async()=>new Response('window.PORTFOLIO_DATA = {"works":[{"id":"a"},{"id":"b"}]};')}};
  t.mock.method(globalThis,"fetch",async (url,options)=>{
    if (url.endsWith("/user")) return Response.json({login:"zhao6822"});
    if (options.method === "GET") return Response.json({sha:"test",content:Buffer.from(JSON.stringify(file)).toString("base64")});
    assert.match(url,/contents\/access.json$/);
    const body=JSON.parse(options.body);
    file=JSON.parse(Buffer.from(body.content,"base64").toString());
    return Response.json({commit:{sha:"new"}});
  });
  const submit=async body=>onRequestPost({env,request:new Request("https://portfolio.test/api/links",{
    method:"POST",headers:{Authorization:"Bearer test"},body:JSON.stringify(body)
  })});
  const result=await submit({action:"custom",code:"SAMPLE123",works:["b","a"]});
  assert.equal(result.status,200);
  assert.equal(file.links[0].digest,await digest("SAMPLE123"));
  assert.deepEqual(file.links[0].works,["b","a"]);
  assert.ok(!JSON.stringify(file).includes("SAMPLE123"));
  assert.equal((await submit({action:"revoke",id:file.links[0].id})).status,200);
  assert.deepEqual(file.links,[]);
});
