import js from '@eslint/js';
import i18next from 'eslint-plugin-i18next';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      'dist/**', 'dist-*/**', 'data/**', 'node_modules/**', 'src/i18n/paraglide/**', 'test-results/**', 'playwright-report/**',
      '.lighthouseci/**', 'pipeline/.venv/**', 'pipeline/tools/**', 'android/**', '.agents/**', '.claude/**',
      '.factory/**', '.impeccable/**', 'graphify-out/**', 'docs/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{js,mjs,ts,tsx}'],
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,
      '@typescript-eslint/consistent-type-imports': 'error',
    },
  },
  {
    // AC24: no literal user-facing text in JSX. All strings come from messages/en.json.
    files: ['src/**/*.tsx'],
    ignores: ['**/*.test.tsx'],
    plugins: { i18next },
    rules: {
      'i18next/no-literal-string': ['error', { mode: 'jsx-only', 'jsx-attributes': { include: ['alt', 'aria-label', 'title', 'placeholder', 'aria-description'] } }],
    },
  },
);
