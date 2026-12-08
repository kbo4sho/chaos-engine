// Lint gate. Existing violations are recorded in eslint-suppressions.json and may only shrink.
// New violation: fix the code. Do NOT run `npm run lint:baseline` to hide it.
// Fixed a baselined violation: run `npm run lint:prune` and commit the smaller file.
import js from '@eslint/js';
import globals from 'globals';

// no-empty (from recommended) rejects `catch {}`. Fix: put a comment in the block saying why ignoring the error is safe,
// or handle/rethrow it. A comment-only block passes.
// Recommended rules, minus unused function arguments and unused catch bindings (both are idiomatic here).
const baseRules = {
  ...js.configs.recommended.rules,
  'no-unused-vars': ['error', { args: 'none', caughtErrors: 'none', ignoreRestSiblings: true }],
};

// Variables the tests fill with file contents (index.html, save-codec.js, ...) or slices of them.
const SOURCE_TEXT = String.raw`/^(scriptContent|source|html|sandboxHtml|opmHtml|flagsScript|flagsSrc|pulseSource|codec|examples|bench|\w+Section)$/`;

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
  // One Part Missing shares one clamp (one-part-missing/clamp.js); a local copy is the weed this rule pulls.
  {
    files: ['one-part-missing/**/*.js'],
    ignores: ['one-part-missing/clamp.js'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: "VariableDeclarator[id.name='clamp'], FunctionDeclaration[id.name='clamp']",
          message: "Don't define clamp here. Import { clamp } from one-part-missing/clamp.js (e.g. './clamp.js').",
        },
      ],
    },
  },
  // Node code: server, scripts, tests, configs.
  {
    files: ['server.js', 'vitest.config.js', 'scripts/**', '__tests__/**'],
    languageOptions: {
      sourceType: 'module',
      globals: { ...globals.node, ...globals.vitest },
    },
  },
  // Tests read index.html and other source as text and assert on substrings. Those pass while the feature is broken.
  // Existing ones are baselined and may only shrink. New behavior needs a test that runs it
  // (see __tests__/mount-layout.test.js, save-codec.test.js, particle-pool.test.js for the pattern).
  {
    files: ['__tests__/**'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: `CallExpression[callee.property.name=/^(toContain|toMatch|toMatchInlineSnapshot)$/][callee.object.callee.name='expect'][callee.object.arguments.0.name=${SOURCE_TEXT}], CallExpression[callee.property.name=/^(toContain|toMatch)$/][callee.object.object.callee.name='expect'][callee.object.object.arguments.0.name=${SOURCE_TEXT}]`,
          message:
            "Don't assert on source text (toContain/toMatch on the file contents). Run the code and assert on what it does, as in __tests__/mount-layout.test.js. A substring check passes while the feature is broken.",
        },
      ],
    },
  },
];
