import { session, portfolio, restrict, record } from "../../lib/portfolio.js";

export async function onRequestPost({ request, env }) {
  const origin = new URL(request.url).origin;
  if (request.headers.get("origin") !== origin) return new Response(null, { status: 403 });
  const link = await session(request, env);
  if (!link) return new Response(null, { status: 403 });
  const id = await request.text();
  const data = restrict(await portfolio(env, origin), link);
  if (!data.works.some(w => w.id === id) && !(id === "__showreel" && data.profile.showreel?.enabled)) {
    return new Response(null, { status: 404 });
  }
  await record(env, link, id);
  return new Response(null, { status: 204 });
}
