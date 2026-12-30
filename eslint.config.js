import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['dist/**', 'node_modules/**', 'public/**', 'test-results/**', 'playwright-report/**'] },
  js.configs.recommended,
  { files: ['src/**/*.js'], languageOptions: { globals: { ...globals.browser }, ecmaVersion: 2024, sourceType: 'module' } },
  { files: ['tests/e2e/**', 'tests/subpath/**'], languageOptions: { globals: { ...globals.node, ...globals.browser }, ecmaVersion: 2024, sourceType: 'module' } },
  { files: ['scripts/**', 'tests/unit/**', 'tests/scanner-set/**', '*.config.js'], languageOptions: { globals: { ...globals.node }, ecmaVersion: 2024, sourceType: 'module' } },
];
