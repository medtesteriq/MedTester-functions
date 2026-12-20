import { onRequest as activate } from './functions/api/activation/[product].js';
import { onRequest as discuss } from './functions/api/discussion/[[route]].js';

function notFound() {
  return new Response(JSON.stringify({ error: 'not_found' }), {
    status: 404,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    const activation = /^\/api\/activation\/(family|oncology)$/.exec(path);
    if (activation) {
      return activate({ request, env, params: { product: activation[1] } });
    }
    const discussion = /^\/api\/discussion\/(family|oncology)\/([A-Za-z0-9_.-]{1,100})$/.exec(path);
    if (discussion) {
      return discuss({ request, env, params: { route: discussion.slice(1) } });
    }
    if (path === '/api' || path.startsWith('/api/')) return notFound();
    return env.ASSETS.fetch(request);
  },
};
