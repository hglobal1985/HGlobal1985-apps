/**
 * 會多花錢的功能（後台「雲端花費」）：全部預設關著，杜杜龍要用才自己打開（2026-12-27）。
 * 關著的時候：轉檔主機完全不開；其他三種免費的照常用，免費的用完就停，不會多花錢。
 */
export type SpendRules = {
  /** 轉檔主機（LibreOffice）。 */
  box: boolean;
  /** 每天免費額度以外的 AI。 */
  ai: boolean;
  /** 每月免費時數以外的雲端瀏覽器。 */
  browser: boolean;
  /** 每月免費封數以外的信。 */
  mail: boolean;
};
export type SpendKey = keyof SpendRules;
export const SPEND_OFF: SpendRules = { box: false, ai: false, browser: false, mail: false };
export const SPENDS: Record<SpendKey, { label: string; /** 關著：什麼會停下來。 */ off: string; /** 打開：大約多少錢。 */ on: string }> = {
  box: {
    label: "轉檔主機",
    off: "關著：舊格式的文件（DOC、PPT、XLS）沒有封面，新放的文件找不到裡面的字，AVI、WebM 影片不能轉文字。檔案照常打開、下載，打開開關以後會自動補做。",
    on: "打開了：每月前 6 小時左右免費，超過以後開一小時約 2 元。做完三分鐘就自己關機。",
  },
  ai: {
    label: "免費額度以外的 AI",
    off: "關著：每天免費的用完就停，隔天早上八點自動接著做。",
    on: "打開了：趕時間的影片可以付費先轉文字，每次都會先看到金額。每月最多花多少在「AI 中心」調。",
  },
  browser: {
    label: "免費時數以外的雲端瀏覽器",
    off: "關著：每月 10 小時快用完就停，YouTube 封面、文件封面等下一期再補。",
    on: "打開了：每月前 10 小時免費，超過以後一小時約 3 元。",
  },
  mail: {
    label: "免費封數以外的信",
    off: "關著：每月 3,000 封快用完就不再寄，App 裡的通知照常。",
    on: "打開了：每月前 3,000 封免費，超過以後一千封約 11 元。",
  },
};
export const SPEND_KEYS = Object.keys(SPENDS) as SpendKey[];
/** 關著的時候，別的地方寫的原因。 */
export const spendWhy = (k: SpendKey): string => `「${SPENDS[k].label}」關著，到後台「雲端花費」可以打開`;
