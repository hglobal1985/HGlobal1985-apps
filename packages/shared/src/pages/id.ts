import { type AdminPage, CENTER_STAFF, HQ, REVIEWERS, SUPER } from "./def.ts";

/** 「id」這一區的後台頁：會員、審核、夫妻、職務、中心、獎銜、每一款 App。 */
export const idPages: AdminPage[] = [
  { code: "reviews", room: "people", title: "審核中心和獎銜", path: "/admin/reviews", icon: "shield-checkmark-outline", roles: REVIEWERS, words: "審核 通過 退回 中心 獎銜 夥伴 新會員 消費者 先審核 沒按過 審核紀錄", hint: "會員填的中心、獎銜，你按了通過才算寰宇夥伴；可以一次按好幾位" },
  { code: "people", room: "people", title: "會員", path: "/admin/people", icon: "ph-users-fill", roles: CENTER_STAFF, words: "會員 找人 名單 停用 停權 刪除 登出 編號 電話 生日 裝置 大頭照 上手 改資料", hint: "找一位會員，看他的資料、幫他改、停用；你負責哪些中心就看得到哪些人" },
  { code: "claims", room: "people", title: "幫人接回帳號", path: "/admin/claims", icon: "help-buoy", roles: SUPER, words: "接回 找不到帳號 忘記登入 換手機 登入方式 LINE Google Apple", hint: "忘了用哪一種登入的人，在這裡幫他接回原本的帳號" },
  { code: "merge", room: "people", title: "重複的人", path: "/admin/merge", icon: "ph-arrows-merge-fill", roles: SUPER, words: "合併 重複 同一個人 兩個帳號 拆回 綁定", hint: "像同一個人的兩個帳號，並排比對以後合起來；七天內可以拆回", old: ["/admin/account-merge"] },
  { code: "names", room: "people", title: "認名字", path: "/admin/names", icon: "ph-identification-card-fill", roles: SUPER, words: "上手 白金 鑽石 會後會 名字 是哪一位 同名 錯字 建議", hint: "會員填的上手名字是哪一位：按了才會接上，沒按之前照名字寫的算" },
  { code: "book", room: "people", title: "人名簿", path: "/admin/book", icon: "ph-address-book-fill", roles: HQ, words: "人名簿 還沒註冊 上台 講師 名字 傳統職業 職稱 大頭照 匯入 匯出 試算表 CSV", hint: "還沒註冊的人（上台的人、上手）的名字、獎銜、中心，註冊以後會和會員合成一個", old: ["/admin/people-book"] },
  { code: "couples", room: "people", title: "夫妻", path: "/admin/couples", icon: "ph-heart-fill", roles: HQ, words: "夫妻 配偶 綁定 解除 獎銜共用 另一半 單身", hint: "誰和誰是夫妻、最近綁定的、看起來像夫妻的" },
  { code: "roles", room: "people", title: "職務", path: "/admin/roles", icon: "ph-user-gear-fill", roles: [...HQ, "president"], words: "職務 審核員 會長 總編輯 小編 課務 音控 票務 活動 秘書 超級管理員 權限 誰能做什麼", hint: "指派職務，和「誰能做什麼」的總表", old: ["/admin/staff-roles", "/admin/perms"] },
  { code: "helpers", room: "people", title: "協助窗口", path: "/admin/helpers", icon: "ph-handshake-fill", roles: SUPER, words: "協助窗口 代改 幫忙改資料 負責 群組 會後會 上手 併成一組", hint: "指定誰可以幫哪些會員改資料；把同一組人的不同寫法併成一組", old: ["/admin/assist"] },
  { code: "fields", room: "people", title: "會員資料的欄位", path: "/admin/fields", icon: "ph-list-checks-fill", roles: HQ, words: "欄位 順序 公開 隱藏 自訂 詞庫 打字提示 社群平台 圖示 必填", hint: "會員資料有哪些欄位、照什麼順序排、打字會提示哪些詞、社群平台有哪些" },
  { code: "name-rules", room: "people", title: "人名關聯規則", path: "/admin/name-rules", icon: "ph-link-bold", roles: SUPER, words: "人名 關聯詞 規則 同名 特殊寫法 簡稱 夫妻 括號", hint: "系統怎麼判斷兩個寫法是同一個人；特別的寫法自己加" },
  { code: "units", room: "places", title: "中心和系統", path: "/admin/units", icon: "ph-buildings-fill", roles: HQ, words: "中心 系統 總部 名單 新增 改名 停用 合併 順序 其他寫法 不在清單", hint: "中心名單的正本：改名以後所有地方一起變" },
  { code: "ranks", room: "look", title: "獎銜和獎章", path: "/admin/ranks", icon: "ph-medal-military-fill", roles: HQ, words: "獎銜 獎章 徽章圖 白金 鑽石 樣式 上傳 順序 中文 英文 簡稱", hint: "獎銜叫什麼、高低順序，和三種樣式的獎章圖" },
  { code: "apps", room: "system", title: "每一款 App", path: "/admin/apps", icon: "ph-squares-four-fill", roles: SUPER, words: "App 登記 接上 新 暫停 停用 金鑰 鑰匙 串接 網址 通知 共用功能 外站 OIDC", hint: "哪幾款 App 用這裡的會員登入：接上新的、停用、換鑰匙、看接好了沒有" },
  { code: "changes", room: "system", title: "會員資料的紀錄", path: "/admin/changes", icon: "ph-clock-counter-clockwise-bold", roles: HQ, words: "誰改的 改了什麼 改前 改後 稽核 還原 會員 夫妻 職務 停用", hint: "會員資料是誰改的、改前改後，十分鐘內可以整批還原" },
];
