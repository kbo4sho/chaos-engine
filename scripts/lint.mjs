// `npm run lint` — ESLint with the baseline ratchet in eslint-suppressions.json.
//   --baseline  record every current violation (only for adopting a new rule; review the diff)
//   --prune     drop baseline entries whose violations were fixed (the baseline only shrinks)
import { spawnSync } from 'node:child_process';

const flag = process.argv[2];
const args = ['eslint', '.'];
if (flag === '--baseline') args.push('--suppress-all');
if (flag === '--prune') args.push('--prune-suppressions');

const { status } = spawnSync('npx', ['--no-install', ...args], { stdio: 'inherit' });
if (status && !flag) {
  console.error(
    '\nlint failed. Fix each reported line; do not hide it with `npm run lint:baseline` or eslint-disable.\n' +
      'If the message says suppressions "do not occur anymore", you fixed baselined violations: run `npm run lint:prune` and commit eslint-suppressions.json.',
  );
}
process.exit(status ?? 1);
