import js from '@eslint/js';
import tseslint from 'typescript-eslint';

/* Typed lint is the second authoring gate. TypeScript proves the shape of a
   surface; this proves the code that builds it has no escape hatch. Authored
   source, scripts, and tools are TypeScript. Tests lint without type rules:
   Playwright's evaluate boundary is `any`, and tsc owns their strictness.
   Configs and the stylelint plugin stay `.mjs` (loader boundary). */
export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/node_modules/**',
      '**/public/**',
      '**/*.d.ts',
      '**/*.{js,mjs,cjs}',
      'apps/web/src/diagrams/generated/**',
    ],
  },
  {
    files: [
      'packages/surface/**/*.{ts,tsx}',
      'packages/theme/**/*.ts',
      'packages/ui/**/*.{ts,tsx}',
      'packages/contracts/**/*.ts',
      'packages/engine/**/*.ts',
      'packages/provider-ts/**/*.ts',
      'packages/provider-merlin/**/*.ts',
      'packages/site/src/**/*.ts',
      'packages/preset-docs/src/**/*.ts',
      'packages/registry/src/**/*.ts',
      'packages/create-merlin/src/**/*.ts',
      'apps/web/**/*.{ts,tsx}',
    ],
    extends: [js.configs.recommended, ...tseslint.configs.strictTypeChecked],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      /* CSS strings interpolate numeric geometry by design. Booleans and
         nullish values stay rejected: those are bugs, not formatting. */
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
      '@typescript-eslint/no-unsafe-assignment': 'error',
      '@typescript-eslint/no-unsafe-call': 'error',
      '@typescript-eslint/no-unsafe-member-access': 'error',
      '@typescript-eslint/no-unsafe-return': 'error',
      '@typescript-eslint/ban-ts-comment': [
        'error',
        { 'ts-expect-error': 'allow-with-description', minimumDescriptionLength: 10 },
      ],
    },
  },
  {
    files: ['scripts/**/*.ts', 'tools/**/*.ts'],
    extends: [js.configs.recommended, ...tseslint.configs.recommendedTypeChecked],
    languageOptions: {
      parserOptions: {
        project: './tsconfig.tools.json',
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
    },
  },
  {
    files: ['tests/**/*.ts', 'playwright.config.ts'],
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
  },
  {
    /* node:test registers each case without awaiting its promise; the runner
       owns the lifecycle, so a floating test callback is the intended form. */
    files: ['packages/theme/*.test.ts'],
    rules: {
      '@typescript-eslint/no-floating-promises': 'off',
    },
  },
);
