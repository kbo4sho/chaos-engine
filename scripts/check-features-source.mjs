// `npm run build` step. features/ is the only copy of the journey docs.
// .cursor/skills/verify-chaos-engine/features must stay a symlink to ../../../features, so the two can never drift.
import { lstatSync, readlinkSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const source = `${root}features`;
const link = `${root}.cursor/skills/verify-chaos-engine/features`;
const expectedTarget = '../../../features';

let problem = null;
try {
  if (!lstatSync(link).isSymbolicLink()) problem = 'it is a real directory (a second copy that can drift)';
  else {
    const target = readlinkSync(link);
    if (target !== expectedTarget)
      problem = `it points at ${target} (need a relative link to ${expectedTarget})`;
    else if (realpathSync(link) !== realpathSync(source))
      problem = `it points at ${target}, but that does not resolve to features/`;
  }
} catch {
  problem = 'it is missing';
}

if (problem) {
  console.error(
    `FEATURES MIRROR .cursor/skills/verify-chaos-engine/features: ${problem}.\n` +
      'Edit journeys only in features/. Restore the committed symlink with:\n' +
      '  git checkout -- .cursor/skills/verify-chaos-engine/features\n' +
      'If Git refuses because a real directory is there, move that directory aside first, then run the checkout. Do not delete it with rm -rf.',
  );
  process.exit(1);
}
console.log('features/: single source, skill link OK');
