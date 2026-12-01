import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'

/** Clean Architecture dependency rule: each layer may only import inward. */
const layer = (files, forbidden, message) => ({
  files,
  rules: {
    'no-restricted-imports': ['error', { patterns: forbidden.map((group) => ({ group: [`**/${group}/**`], message })) }],
  },
})

export default tseslint.config(
  { ignores: ['dist'] },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      ecmaVersion: 2022,
      globals: { ...globals.browser, ...globals.node },
    },
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
    },
  },
  layer(['src/domain/**'], ['application', 'adapters', 'infrastructure', 'ui'], 'Domain must not depend on outer layers.'),
  layer(['src/application/**'], ['adapters', 'infrastructure', 'ui'], 'Use cases must depend on ports, not on adapters or frameworks.'),
  layer(['src/adapters/**'], ['infrastructure', 'ui'], 'Adapters must not depend on infrastructure or UI.'),
  layer(['src/ui/**'], ['infrastructure'], 'The web UI must not import Node-only infrastructure.'),
)
