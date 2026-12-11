// POST /api/scan  (routed here by netlify.toml). Netlify Functions v2.
import { handleRawBody } from '../../server/scan.js';

// Netlify stops a synchronous function at 60 seconds. server/scan.js budgets
// 70 s (sized for Vercel's 300 s), so cap it here to leave time to return the
// app's own "busy" error instead of a platform timeout. server/scan.js itself
// is unchanged.
export const NETLIFY_SCAN_BUDGET_MS = 50_000;

export default async (request) => {
  if (request.method !== 'POST') {
    return Response.json({ error: 'Not found.' }, { status: 404 });
  }
  let raw;
  try {
    raw = await request.text();
  } catch {
    return Response.json({ error: 'The scan request could not be read.' }, { status: 400 });
  }
  const result = await handleRawBody(raw, { budgetMs: NETLIFY_SCAN_BUDGET_MS });
  return Response.json(result.body, { status: result.status });
};
