// Validates an unlock code (Vercel). Same check as the Netlify function.
import { isValidCode } from '../server/unlock.js';

export async function POST(request) {
  let body;
  try { body = await request.json(); } catch { return Response.json({ valid: false }, { status: 400 }); }
  return Response.json({ valid: isValidCode(body?.code) });
}
