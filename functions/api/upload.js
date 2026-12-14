import { verifyOwner } from "../../lib/github.js";
import { sign } from "../../lib/cos.js";

export async function onRequestPost({request, env}) {
  const auth = request.headers.get("Authorization") || "";
  if (!auth.startsWith("Bearer ") || !(await verifyOwner(auth.slice(7)))) return new Response(null,{status:401});
  const path = "/portfolio/" + crypto.randomUUID() + ".mp4";
  try {
    const url = await sign(env, "put", path);
    return Response.json({url, video:url.split("?")[0]}, {headers:{"Cache-Control":"no-store"}});
  } catch {
    return Response.json({error:"未配置 COS 上传"}, {status:503});
  }
}
