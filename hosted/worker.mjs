// build.mjs provides the trusted workflow and the same prompt builder used by Peek & Tweak.
import { guideContract } from './contract.mjs';

const respond = (data, status = 200) => Response.json(data, {
  status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
});

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== '/api/guide') return env.ASSETS.fetch(request);
    if (request.method !== 'POST') return respond({}, 405);
    if (request.headers.get('Origin') !== url.origin) return respond({}, 403);
    if (request.headers.get('Content-Type')?.split(';')[0] !== 'application/json') return respond({}, 415);
    const size = Number(request.headers.get('Content-Length'));
    if (!Number.isSafeInteger(size) || size < 1 || size > 120000) return respond({}, 413);
    if (!env.AI || !env.GUIDE_LIMIT) return respond({}, 503);
    let input, messages;
    try {
      const body = await request.json();
      input = body.input;
      messages = guideContract.build(input);
      // A stale client must not display a prompt different from the one sent.
      if (body.digest !== await guideContract.digest(messages)) return respond({}, 409);
    } catch {
      return respond({}, 400);
    }
    try {
      const key = request.headers.get('CF-Connecting-IP') || 'unknown';
      if (!(await env.GUIDE_LIMIT.limit({ key })).success) return respond({}, 429);
      const answer = await env.AI.run(env.GUIDE_MODEL, {
        messages, max_tokens: 1200, temperature: 0.2,
        response_format: { type: 'json_schema', json_schema: guideContract.schema },
      });
      return respond(guideContract.check(answer.response, input.notes));
    } catch {
      return respond({}, 502);
    }
  },
};
