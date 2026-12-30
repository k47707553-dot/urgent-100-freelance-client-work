// Lints the bundled JavaScript that actually ships, so no TypeScript parser is needed. Types are covered by `npm run typecheck`.
const browser = ['window', 'document', 'navigator', 'location', 'localStorage', 'console', 'performance', 'requestAnimationFrame', 'cancelAnimationFrame', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'addEventListener', 'removeEventListener', 'matchMedia', 'innerWidth', 'innerHeight', 'devicePixelRatio', 'CSS', 'URL', 'WebSocket', 'AudioContext', 'OfflineAudioContext', 'HTMLElement', 'HTMLInputElement', 'HTMLButtonElement', 'HTMLCanvasElement', 'SVGElement', 'Node', 'Element', 'Event', 'KeyboardEvent', 'PointerEvent', 'WebGL2RenderingContext', 'OffscreenCanvas', 'crypto', 'structuredClone', 'getComputedStyle', 'URLSearchParams', 'Image', 'Path2D']
export default [{
  files: ['dist/js/*.js'],
  languageOptions: { ecmaVersion: 2024, sourceType: 'script', globals: Object.fromEntries(browser.map((g) => [g, 'readonly'])) },
  linterOptions: { reportUnusedDisableDirectives: true },
  rules: {
    'no-undef': 'error', 'no-unused-vars': ['error', { args: 'none', caughtErrors: 'none', varsIgnorePattern: '^(\\$|_)' }], 'no-dupe-keys': 'error', 'no-dupe-else-if': 'error', 'no-duplicate-case': 'error', 'no-unreachable': 'error', 'no-fallthrough': 'error',
    'no-self-assign': 'error', 'no-self-compare': 'error', 'no-constant-condition': ['error', { checkLoops: false }], 'no-const-assign': 'error', 'no-redeclare': 'error', 'no-func-assign': 'error', 'no-import-assign': 'error', 'use-isnan': 'error', 'valid-typeof': 'error',
    'no-unsafe-negation': 'error', 'no-unsafe-optional-chaining': 'error', 'no-loss-of-precision': 'error', 'no-empty': 'error', 'no-eval': 'error', 'no-implied-eval': 'error', eqeqeq: ['error', 'smart'], 'no-throw-literal': 'error', 'no-async-promise-executor': 'error', 'no-compare-neg-zero': 'error', 'no-sparse-arrays': 'error', 'no-setter-return': 'error', 'getter-return': 'error',
  },
}]
