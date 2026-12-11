// POST /api/unlock  { code } -> { valid: boolean }
import { isValidCode } from '../../server/unlock.js';

export default async (request) => {
  if (request.method !== 'POST') {
    return Response.json({ valid: false }, { status: 404 });
  }
  let body;
  try {
    body = await request.json();
  } catch {
    return Response.json({ valid: false }, { status: 400 });
  }
  return Response.json({ valid: isValidCode(body?.code) });
};
