import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/node_modules/**',
      'playwright-report/**',
      'test-results/**',
      'e2e/playwright-report/**',
      'e2e/test-results/**',
      'server/src/db/migrations/**',
      '.superpowers/**',
      '.claude/**',
      '.agents/**',
      'odd/**',
      '.vercel/**',
    ],
  },
  ...tseslint.configs.recommended,
  {
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
);
