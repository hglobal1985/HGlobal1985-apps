import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
export default [
 {ignores:['**/dist/**','**/.wrangler/**','**/.expo/**','**/node_modules/**','**/.build-tests/**','apps/launch/big-static/**' /* 字體與 PDF 閱讀元件（第三方壓縮檔），不檢查 */,'apps/homework-app/public/flower-garden-3d/**' /* 花園 3D：作者授權範本與 three.js 壓縮檔，不檢查 */]},
 {linterOptions:{reportUnusedDisableDirectives:'off'}},
 js.configs.recommended,
 ...tseslint.configs.recommended,
 {files:['**/*.ts','**/*.tsx'],languageOptions:{globals:{...globals.browser,...globals.node,...globals.serviceworker}}},
 {files:['**/*.ts','**/*.tsx'],rules:{'@typescript-eslint/no-explicit-any':'off','@typescript-eslint/no-unused-vars':['warn',{argsIgnorePattern:'^_',varsIgnorePattern:'^_'}]}},
 {files:['**/*.tsx','**/*.ts'],plugins:{'react-hooks':{rules:{'rules-of-hooks':reactHooks.rules['rules-of-hooks'],'exhaustive-deps':{create:()=>({})}}}},rules:{'react-hooks/rules-of-hooks':'error' /* hook 不可以放在提早 return 後面或條件裡（杜杜龍 2026-12-21 登入瞬間閃錯誤畫面） */,'no-control-regex':'off','no-irregular-whitespace':'off','@typescript-eslint/no-require-imports':'off','@typescript-eslint/no-unused-expressions':'off'}},
 {files:['**/*.mjs'],languageOptions:{globals:globals.node}},
 // 直接放進網頁的小程式（短影音第一支先連線）：瀏覽器環境
 {files:['apps/launch/scripts/reel0.js'],languageOptions:{sourceType:'script',globals:globals.browser}},
 // 輕量網頁版 App 的瀏覽器原生 JS（hglobal-join，杜杜龍 2026-12-16）：瀏覽器環境、ES5 寫法（空 catch、短路呼叫）
 {files:['apps/hglobal-join/src/web/**/*.js'],languageOptions:{sourceType:'script',globals:{...globals.browser,HJAuth:'readonly'}},rules:{'no-empty':'off','@typescript-eslint/no-unused-vars':'off','@typescript-eslint/no-unused-expressions':'off'}}
];
