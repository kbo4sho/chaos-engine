// Lint gate. Existing violations are recorded in eslint-suppressions.json and may only shrink.
// New violation: fix the code. Do NOT run `npm run lint:baseline` to hide it.
// Fixed a baselined violation: run `npm run lint:prune` and commit the smaller file.
import js from '@eslint/js';
import globals from 'globals';

// Recommended rules, minus unused function arguments and unused catch bindings (both are idiomatic here).
const baseRules = {
  ...js.configs.recommended.rules,
  'no-unused-vars': ['error', { args: 'none', caughtErrors: 'none', ignoreRestSiblings: true }],
};

export default [
  {
    ignores: [
      'vendor/**',
      'one-part-missing/bench-release.js',
      'node_modules/**',
      'artifacts/**',
      'output/**',
      'bench/raw/**',
      '.playwright-cli/**',
    ],
  },
  // Browser code: ES modules (one-part-missing desks) and classic scripts (engine, examples).
  {
    files: ['**/*.js', '**/*.mjs'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: { ...globals.browser, ...globals.worker, ...globals.serviceworker },
    },
    rules: baseRules,
  },
  {
    files: ['engine/**', 'examples/**', 'save-codec.js'],
    languageOptions: { sourceType: 'script' },
  },
  // Node code: server, scripts, tests, configs.
  {
    files: ['server.js', 'vitest.config.js', 'scripts/**', '__tests__/**'],
    languageOptions: {
      sourceType: 'module',
      globals: { ...globals.node, ...globals.vitest },
    },
  },
];
