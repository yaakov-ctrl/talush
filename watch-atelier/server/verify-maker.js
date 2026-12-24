// Approve (or withdraw) a watchmaker: node server/verify-maker.js <email> [--revoke]
// Safe while the server runs: it only reads db.json and writes its own verified.json beside it,
// which the server picks up on the next request. Set DATA_DIR as you do for the server.
import { readFile, writeFile, rename } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const VERIFIED_FILE = 'verified.json';

const readJson = async (file, missing) => {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT' && missing) return missing;
    throw err;
  }
};

export async function verifyMaker(dataDir, email, verified = true) {
  const db = await readJson(join(dataDir, 'db.json'), { users: [] });
  const wanted = String(email).trim().toLowerCase();
  const user = db.users.find((u) => u.email === wanted);
  if (!user) throw new Error(`No account for ${wanted}`);
  if (user.role !== 'maker') throw new Error(`${wanted} is not a watchmaker account`);
  const file = join(dataDir, VERIFIED_FILE);
  const marks = await readJson(file, {});
  marks[user.id] = verified;
  const temp = `${file}.${process.pid}.tmp`;
  await writeFile(temp, JSON.stringify(marks), { mode: 0o600 });
  await rename(temp, file);
  return user;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const email = args.find((a) => !a.startsWith('--'));
  const revoke = args.includes('--revoke');
  const dataDir = process.env.DATA_DIR ? resolve(process.env.DATA_DIR) : join(dirname(fileURLToPath(import.meta.url)), '..', 'data');
  if (!email) {
    console.error('Usage: node server/verify-maker.js <email> [--revoke]');
    process.exit(2);
  }
  try {
    const user = await verifyMaker(dataDir, email, !revoke);
    console.log(`${revoke ? 'Withdrawn' : 'Verified'}: ${user.workshop || user.name} <${user.email}>`);
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
}
