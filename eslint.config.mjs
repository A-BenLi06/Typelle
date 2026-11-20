import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['vendor/**', 'artifacts/**', 'uwp/**/bin/**', 'uwp/**/obj/**'] },
  {
    files: ['**/*.{js,mjs,cjs}'],
    languageOptions: { ecmaVersion: 2022 },
    rules: {
      ...js.configs.recommended.rules,
      'no-unused-vars': ['warn', { args: 'none', caughtErrors: 'none' }],
      'no-unreachable-loop': 'error',
      'no-self-compare': 'error',
      'no-new-wrappers': 'error',
      'no-template-curly-in-string': 'warn'
    }
  },
  {
    files: ['eslint.config.mjs', 'tools/**/*.mjs', 'tests/**/*.mjs', 'shared/editor-core/*.cjs'],
    ignores: ['tests/editor-core-refinement-cases.mjs'],
    languageOptions: { globals: globals.node }
  },
  {
    files: ['app.js', 'release-metadata.js', 'third-party-notices.js', 'shared/editor-core/*.js', 'tests/lib/upstream-dom.js'],
    languageOptions: { sourceType: 'script', ecmaVersion: 2017, globals: globals.browser }
  },
  {
    files: ['shared/editor-core/*.js'],
    languageOptions: { globals: { module: 'readonly', require: 'readonly' } }
  },
  {
    // These runners serialize callback bodies into the browser page.
    files: ['tests/run-editor-code-highlight.mjs', 'tests/run-editor-source-code.mjs'],
    languageOptions: { globals: globals.browser }
  },
  {
    files: ['tests/editor-core-refinement-cases.mjs'],
    languageOptions: { globals: { ...globals.browser, EditorCore: 'readonly' } }
  }
];
