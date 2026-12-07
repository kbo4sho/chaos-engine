// `npm run build` step. features/ is the only copy of the journey docs.
// .cursor/skills/verify-chaos-engine/features must stay a symlink to it, so the two can never drift.
import { lstatSync, readlinkSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const source = `${root}features`;
const link = `${root}.cursor/skills/verify-chaos-engine/features`;

let problem = null;
try {
  if (!lstatSync(link).isSymbolicLink()) problem = 'it is a real directory (a second copy that can drift)';
  else if (realpathSync(link) !== realpathSync(source)) problem = `it points at ${readlinkSync(link)}`;
} catch {
  problem = 'it is missing';
}

if (problem) {
  console.error(
    `FEATURES MIRROR ${link.replace(root, '')}: ${problem}.\n` +
      'Edit journeys only in features/. Restore the link:\n' +
      '  rm -rf .cursor/skills/verify-chaos-engine/features && ln -s ../../../features .cursor/skills/verify-chaos-engine/features',
  );
  process.exit(1);
}
console.log('features/: single source, skill link OK');
