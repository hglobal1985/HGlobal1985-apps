/** 儲存櫃各頁上方工具列的標題（杜杜龍 2026-12-17）：「XXX的頻道」；還不知道是誰時只寫「頻道」。「我」頁的按鈕仍叫 Line儲存櫃。 */
export const channelTitle = (name?: string | null) => (name?.trim() ? `${name.trim()}的頻道` : "頻道");
