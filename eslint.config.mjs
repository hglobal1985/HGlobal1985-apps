import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
export default [
 {ignores:['**/dist/**','**/.wrangler/**','**/.expo/**','**/node_modules/**','**/.build-tests/**','apps/app/stage/demo/.media/**' /* 示範用的影片片段（副檔名剛好也是 .ts） */,'apps/launch/big-static/**','apps/app/public/{fonts,pdfjs,office}/**' /* 字體、PDF 與 Word 閱讀元件（第三方壓縮檔），不檢查 */,'apps/homework-app/public/flower-garden-3d/**' /* 花園 3D：作者授權範本與 three.js 壓縮檔，不檢查 */]},
 {linterOptions:{reportUnusedDisableDirectives:'off'}},
 js.configs.recommended,
 ...tseslint.configs.recommended,
 {files:['**/*.ts','**/*.tsx'],languageOptions:{globals:{...globals.browser,...globals.node,...globals.serviceworker}}},
 {files:['**/*.ts','**/*.tsx'],rules:{'@typescript-eslint/no-explicit-any':'off','@typescript-eslint/no-unused-vars':['warn',{argsIgnorePattern:'^_',varsIgnorePattern:'^_'}]}},
 {files:['**/*.tsx','**/*.ts'],plugins:{'react-hooks':{rules:{'rules-of-hooks':reactHooks.rules['rules-of-hooks'],'exhaustive-deps':{create:()=>({})}}}},rules:{'react-hooks/rules-of-hooks':'error' /* hook 不可以放在提早 return 後面或條件裡（杜杜龍 2026-12-21 登入瞬間閃錯誤畫面） */,'no-control-regex':'off','no-irregular-whitespace':'off','@typescript-eslint/no-require-imports':'off','@typescript-eslint/no-unused-expressions':'off'}},
 // 新版（2026-12-25 起）：useEffect、useMemo、useCallback 用到的東西一定要寫齊，畫面才不會拿到舊的值
 {files:['apps/app/{app,src}/**/*.{ts,tsx}','packages/kit/src/**/*.{ts,tsx}'],plugins:{hooks:{rules:{'exhaustive-deps':reactHooks.rules['exhaustive-deps']}}},rules:{'hooks/exhaustive-deps':'error'}},
 {files:['**/*.mjs'],languageOptions:{globals:globals.node}},
 // 打包工具的設定（Metro、Babel 只收 CommonJS）
 {files:['**/*.cjs','apps/app/*.config.js'],languageOptions:{sourceType:'commonjs',globals:globals.node},rules:{'@typescript-eslint/no-require-imports':'off'}},
 {files:['apps/app/index*.js'],languageOptions:{globals:{...globals.browser,require:'readonly'}},rules:{'@typescript-eslint/no-require-imports':'off'}},
 // 用真的瀏覽器跑的測試和量速度的工具：同一個檔裡有在瀏覽器裡跑的程式
 {files:['apps/app/{stage,sw}/tests/**/*.mjs','apps/app/stage/smooth/*.{js,mjs}','apps/app/tests/live/**/*.mjs','tools/{look,speed,move}/**/*.mjs'],languageOptions:{globals:{...globals.browser,...globals.node}},rules:{'@typescript-eslint/no-unused-vars':['error',{argsIgnorePattern:'^_',varsIgnorePattern:'^_'}],'@typescript-eslint/no-unused-expressions':'off','no-irregular-whitespace':'off'}},
 // 換掉 react-native-web 大檔案的精簡版（跟著網頁一起打包）
 {files:['apps/app/scripts/web-lite/**/*.js'],languageOptions:{globals:globals.browser}},
 // 直接放進網頁的小程式（短影音第一支先連線）：瀏覽器環境
 {files:['apps/launch/scripts/reel0.js'],languageOptions:{sourceType:'script',globals:globals.browser}},
 // 輕量網頁版 App 的瀏覽器原生 JS（hglobal-join，杜杜龍 2026-12-16）：瀏覽器環境、ES5 寫法（空 catch、短路呼叫）
 {files:['apps/hglobal-join/src/web/**/*.js'],languageOptions:{sourceType:'script',globals:{...globals.browser,HJAuth:'readonly'}},rules:{'no-empty':'off','@typescript-eslint/no-unused-vars':'off','@typescript-eslint/no-unused-expressions':'off'}}
];
