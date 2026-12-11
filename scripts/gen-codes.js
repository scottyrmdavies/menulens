// Generates signed unlock codes. Usage:
//   node scripts/gen-codes.js [count]
// Reads UNLOCK_SECRET from the environment or UNLOCK_SECRET.local; creates
// that file if neither exists. Writes UNLOCK_CODES.local.txt (one per line).
// Both files are gitignored. Never prints the secret.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import process from 'node:process';
import { makeCode } from '../server/unlock.js';

const count = Number(process.argv[2]) || 500;
let secret = process.env.UNLOCK_SECRET;
if (!secret && existsSync('UNLOCK_SECRET.local')) secret = readFileSync('UNLOCK_SECRET.local', 'utf8').trim();
if (!secret) {
  secret = randomBytes(32).toString('hex');
  writeFileSync('UNLOCK_SECRET.local', `${secret}\n`, { mode: 0o600 });
  console.log('Created UNLOCK_SECRET.local');
}
const codes = new Set();
while (codes.size < count) codes.add(makeCode(secret));
writeFileSync('UNLOCK_CODES.local.txt', [...codes].join('\n') + '\n');
console.log(`Wrote ${codes.size} codes to UNLOCK_CODES.local.txt`);
