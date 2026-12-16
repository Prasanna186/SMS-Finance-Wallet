import { readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

const config = JSON.parse(readFileSync('firebase-applet-config.json', 'utf8'));
const project = config.projectId;
const database = config.firestoreDatabaseId;
if (typeof project !== 'string' || !/^[a-z0-9-]+$/.test(project) ||
    typeof database !== 'string' || !/^[a-z0-9-]+$/.test(database)) {
  throw new Error('A valid Firebase project and named database are required.');
}
const filename = '.firebase-rules-' + randomUUID() + '.json';
writeFileSync(filename, JSON.stringify({ firestore: [{ database, rules: 'firestore.rules' }] }), { flag: 'wx' });
try {
  const result = spawnSync(process.platform === 'win32' ? 'npx.cmd' : 'npx', [
    '--yes', 'firebase-tools', 'deploy', '--only', 'firestore:rules',
    '--project', project, '--config', filename, '--non-interactive',
  ], { stdio: 'inherit', shell: process.platform === 'win32' });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} finally {
  unlinkSync(filename);
}
