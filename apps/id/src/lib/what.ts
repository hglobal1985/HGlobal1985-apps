/** 每一種改變叫什麼（後台「操作紀錄」用中文列出來，不顯示代號）。新的動作一定要先寫在這裡，不然型別檢查不會過。 */
export const WHAT = {
  // 本人
  "me.save": "改自己的資料", "me.setup": "填好第一次的資料", "me.identity": "切換身分", "me.numbers": "改會員編號", "me.avatar": "換頭像", "me.shown": "改公開或隱藏", "me.couple": "綁定夫妻", "me.uncouple": "解除夫妻", "me.couple.set": "改夫妻的設定", "me.team.refuse": "說「不是我的團隊」", "me.social": "改社群連結", "me.notice": "看過個資說明", "me.export": "下載自己的資料", "me.gone": "刪除自己的帳號", "me.card": "邀請卡",
  // 審核
  "review.approve": "審核通過", "review.reject": "審核退回", "review.auto": "自動通過審核", "review.release": "放行等待中的會員消費者",
  // 後台、協助
  "person.save": "改會員資料", "person.bulk": "批次修改會員資料", "person.assist": "協助會員改資料", "person.add": "新增人名簿", "person.gone": "刪除會員", "person.off": "停用帳號", "person.on": "恢復帳號", "person.signout": "強制登出", "person.founder": "設定創辦人（舊的開關，已移除）", "person.import": "匯入人名簿",
  "merge": "合併帳號", "split": "拆回合併的帳號", "dup.different": "確認不是同一個人", "claim.done": "幫人接回帳號", "claim.no": "不接回帳號",
  "couple.bind": "後台綁定夫妻", "couple.unbind": "後台解除夫妻", "couple.set": "改夫妻的設定", "name.link": "認名字", "name.merge": "合併不同寫法", "name.split": "拆開不同寫法",
  "role.set": "指派職務", "helper.set": "設定協助窗口", "unit.save": "改組織", "unit.merge": "合併單位", "rank.save": "改獎銜", "badge.save": "換獎章圖", "field.save": "改欄位", "term.save": "改詞庫", "platform.save": "改社群平台",
  "app.save": "改 App 登記", "app.state": "暫停或停用 App", "app.key": "App 的鑰匙", "app.drop": "刪除 App 登記", "feature.save": "改共用功能", "setting.save": "改會員中心設定",
  "undo": "復原", "restore": "從備份還原",
  // 登入
  "member.new": "新會員註冊", "member.back": "刪除過帳號，又回來了", "person.purge": "永久清除刪除過的帳號", "login.link": "加一種登入方式", "login.unlink": "拿掉一種登入方式", "key.add": "登記後台用的通行金鑰", "key.drop": "拿掉後台用的通行金鑰", "move": "從舊會員中心搬過來",
} as const;
export type What = keyof typeof WHAT;
/** 做完時畫面下方那一句（後面接「復原」）；沒列的都是「已存好」。 */
const DONE: Partial<Record<What, string>> = {
  "review.approve": "已通過", "review.reject": "已退回", "dup.different": "已記下，不會再問", "name.link": "已記下", "name.merge": "已合併成同一種寫法", "name.split": "已拆開",
  "couple.bind": "已綁定為夫妻", "couple.unbind": "已解除夫妻綁定", "me.uncouple": "已解除夫妻綁定", "unit.merge": "已合併",
};
export const doneLabel = (what: What): string => DONE[what] ?? "已存好";
/** 只有超級管理員能做的：事後按復原也一樣（指派職務要看是不是總部的那兩種，見 members/undo.ts）。 */
export const BOSS = /^(app\.|feature\.|setting\.|helper\.|name\.|rank\.|badge\.|field\.|unit\.merge$|dup\.|person\.founder$)/;
export const whatLabel = (what: string): string => (WHAT as Record<string, string>)[what] ?? what;
