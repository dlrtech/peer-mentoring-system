// McCabe ölçümü için (docs/quality/README.md). Projenin linter'ı oxlint'tir; bu dosya yalnızca ölçüm içindir.
export default [
  {
    files: ['**/*.js', '**/*.jsx'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    rules: { complexity: ['warn', 0] },
  },
]
