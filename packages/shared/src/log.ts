/** 操作紀錄（audit 那張表）給人看的樣子：動作代碼 → 中文、分類。新增動作時在 SAY 加一行；沒加也看得懂，只是比較籠統（「改了課程」）。 */

/** 篩選用的分類；kinds＝audit(c, 動作, 種類, …) 的第三個參數。 */
export const LOG_GROUPS = [
  { key: "course", label: "課程與教材", kinds: ["course", "series", "brand", "zone", "block", "lesson", "media", "file", "word", "term", "search", "speech", "glossary", "opener", "reel"] },
  { key: "order", label: "報名", kinds: ["order"] },
  { key: "place", label: "中心、相簿、食譜、清單、徽章", kinds: ["center", "parking", "recipe", "list", "photo", "album", "badge"] },
  { key: "people", label: "人和職務", kinds: ["member", "role", "person"] },
  { key: "talk", label: "聊天和通知", kinds: ["chat", "notice", "comment", "line"] },
  { key: "setting", label: "後台設定", kinds: ["setting"] },
  { key: "system", label: "系統", kinds: ["todo", "job", "cron", "release", "backup", "app", "guard", "ai", "device"] },
] as const satisfies readonly { key: string; label: string; kinds: readonly string[] }[];
export type LogGroup = (typeof LOG_GROUPS)[number]["key"];

const SAY: Record<string, string> = {
  "course.create": "新增課程", "course.update": "改課程", "course.trash": "把課程丟進回收桶", "course.untrash": "救回課程", "course.erase": "永久刪除課程",
  "series.settings": "改系列", "series.apply": "把系列的設定套用到每一張卡", "series.roster": "把學員加進整個系列", "zone.move": "換專區", slug: "改短網址",
  "helper.invite": "邀請這一堂的幫手", "helper.accept": "答應當這一堂的幫手", "helper.set": "改這一堂的幫手", "helper.remove": "收回這一堂的幫手",
  "editor.set": "給小編權限", "editor.remove": "收回小編",
  "order.ask": "報名（等審核）", "order.join": "報名", "order.code": "用邀請連結報名", "order.cancel": "取消報名", "order.ok": "通過報名", "order.back": "退回報名", "order.out": "移除上課資格", "order.undo": "復原剛剛的審核", "order.rule": "改誰負責審核報名",
  "roster.export": "下載學員名單", "followers.export": "下載訂閱名單",
  "badge.add": "新增徽章", "badge.edit": "改徽章", "badge.remove": "刪掉徽章", "badge.draw": "重新抽選影片徽章", "search.words": "改搜尋的關聯詞",
  "recipe.send": "投稿食譜", "recipe.ok": "通過食譜", "recipe.back": "退回食譜", "recipe.author": "換食譜的作者",
  "backdrop.add": "新增清單底圖", "backdrop.remove": "刪掉清單底圖",
  "photo.add": "上傳照片", "photo.fix": "修照片", "photo.remove": "刪掉照片", "photo.order": "排照片的順序", "center.album.add": "新增中心的相簿", "center.album.fix": "改中心的相簿", "center.album.remove": "刪掉中心的相簿", "center.album.order": "排中心相簿的順序",
  "center.schedule": "上傳課表", "center.schedule.remove": "刪掉課表", "center.info": "改中心的資料", "parking.save": "改停車場", "parking.remove": "刪掉停車場",
  "todo.seen": "在「今天」按確認沒問題、略過", "depot.add": "放檔案進檔案庫", "depot.tags": "改檔案的標籤", "depot.move": "把檔案搬到別的資料夾", "depot.note": "寫檔案的備註", "depot.save": "改檔案給誰下載", "depot.name": "改檔案的名稱", "depot.swap": "更換檔案的內容", "depot.level": "改檔案給誰看", "depot.bin": "把檔案丟進回收桶", "depot.restore": "救回檔案", "depot.purge": "永久刪除檔案", "depot.fine": "看過，不是重複的檔案",
  "depot.folder.add": "新增檔案庫的資料夾", "depot.folder.edit": "改檔案庫的資料夾", "depot.folder.remove": "刪掉檔案庫的資料夾", "depot.tag.new": "新增檔案的分類標籤", "depot.tag.edit": "改標籤的圖示、短網址", "depot.ask": "申請新標籤", "depot.ask.ok": "通過新標籤", "depot.ask.no": "不新增申請的標籤",
  "line.bind": "綁定 LINE", "line.unbind": "解除 LINE 綁定", "line.menu": "重新做 LINE 下方選單", "locker.quota": "個別指定雲端檔案的容量",
  "chat.secretaries": "改總部秘書", setting: "改設定", pictures: "改圖片畫質", "setting.undo": "復原設定", shorts: "改短片的長度",
  "word.on": "留用關鍵字", "word.off": "不要的關鍵字", "word.into": "把關鍵字併成同一個", "word.split": "把併過的關鍵字拆開", "word.all": "還沒看過的關鍵字全部留用", "word.undo": "復原關鍵字", "word.play": "改影片的關鍵字", "word.read": "請 AI 重新讀關鍵字",
  "term.add": "新增分類或場地", "term.rename": "全站一起改名", "term.merge": "全站合併成同一個", "term.remove": "刪掉分類或場地", "term.undo": "復原分類或場地", "series.order": "調整系列裡的順序", "series.add": "新增系列", "series.remove": "刪掉系列", brand: "改品牌",
  "speech.start": "開始轉逐字稿", "speech.redo": "從頭重做逐字稿", "speech.remove": "刪掉逐字稿", "speech.pay": "同意逐字稿付費", "speech.unpay": "取消逐字稿付費",
  "previews.again": "重新做檔案的封面和文字", "fix.ok": "採用改錯字", "fix.no": "不採用改錯字", "speech.reader.add": "讓他看得到逐字稿", "speech.reader.remove": "不再看得到逐字稿", "glossary.add": "新增詞庫的詞", "glossary.edit": "改詞庫的詞", "glossary.remove": "刪掉詞庫的詞", "glossary.paste": "整批貼上詞庫",
  "reels.films": "改微信影片在短影音的分類",
  "opener.add": "新增開場短影音", "opener.swap": "換掉開場短影音", "opener.hide": "收起開場短影音", "opener.show": "放回開場短影音", "opener.remove": "刪掉開場短影音",
  "import.add": "新增匯入來源", "import.edit": "改匯入來源", "import.remove": "拿掉匯入來源", "import.out": "拿掉匯入加進來的教材",
  "person.photo": "換人物的照片", "person.photo.remove": "拿掉人物的照片", "person.photo.hide": "把人物的照片設成不公開", "person.photo.show": "把人物的照片改回公開", "person.link": "把人物連到會員", "person.unlink": "把人物和會員分開", "person.merge": "把兩個人物合併", "person.rename": "改人物的名字", "person.edit": "改人物的資料",
  "order.name": "看了報名的真實姓名",
  "lesson.ai": "請 AI 挑影片封面", "lesson.still": "再抓一次影片封面",
  "file.shrink": "舊照片重新壓縮", "ai.posters": "海報重新整理欄位",
  "file.drop": "把沒人用的檔案丟進回收桶", "file.erase": "永久刪除檔案",
  "ai.extra": "單獨給 AI 次數", "ask.edit": "改問答庫的答案", "ask.again": "請 AI 重新回答", "ask.drop": "刪掉問答庫的一題", "ask.add": "補充 AI 的回答", "ask.q": "改 AI 的題目", "ask.make": "請 AI 出題", "job.again": "重試背景工作", "job.drop": "背景工作不做了", "cron.now": "現在就做一次", "release.back": "換版本", "backup.restore": "把備份放回去",
  "cost.resume": "恢復背景工作", "cost.key": "換用量金鑰", "cost.day": "改帳單日", "stats.own": "改我的裝置",
};
const KIND: Record<string, string> = { reel: "短影音", todo: "待辦", badge: "徽章", search: "搜尋", course: "課程", series: "系列", brand: "品牌", block: "區塊", lesson: "教材", media: "影片", file: "檔案", order: "報名", center: "中心", parking: "停車場", recipe: "食譜", list: "清單", photo: "照片", album: "相簿", member: "會員", role: "職務", person: "人物", chat: "聊天", notice: "通知", comment: "留言", line: "LINE", setting: "設定", word: "關鍵字", speech: "逐字稿", glossary: "詞庫的詞", opener: "開場短影音", term: "分類、場地", job: "背景工作", ai: "AI" };
const VERB: Record<string, string> = { add: "新增", create: "新增", edit: "改了", save: "改了", set: "改了", order: "調整順序：", remove: "刪掉", undo: "復原", trash: "丟進回收桶：", merge: "合併" };
/** 「改課程」「通過報名」。 */
export function logSay(action: string, kind: string): string {
  const say = SAY[action];
  if (say) return say;
  return `${VERB[action.split(".").at(-1)!] ?? "改了"}${action.includes(".kind.") ? `${KIND[kind] ?? kind}分類` : (KIND[kind] ?? kind)}`;
}
export type LogRow = {
  id: number;
  at: string;
  /** null＝系統自動做的。 */
  by: { id: string; name: string; avatar: string | null } | null;
  say: string;
  /** 對哪一個做的（課名、中心、會員…）；找不到就空白。 */
  target: string;
  /** 點下去要去的地方；沒有就空白。 */
  href: string;
  detail: string;
};
/** GET /admin/log?by=people|auto&group=&who=&q=&after= */
export type LogPage = { items: LogRow[]; next: string | null };
