/** 這一區負責寫的資料表（kernel/tables.ts）。新增資料表時，建表檔和這裡要一起改。 */
import { type Tables, move, stay } from "../../kernel/tables.ts";

const FIND = { what: "影片裡講過哪些字（搜尋用的索引）", backup: { skip: "可以從逐字稿重新整理出來（seek.ts）" } } as const;

export const tables: Tables = {
  transcripts: { what: "每一支影片、聲音的逐字稿做到哪裡", members: { pay_id: stay("blank"), by_id: stay() }, files: ["audio_key"], backup: true },
  transcript_parts: { what: "逐字稿的內容，一分鐘一筆", backup: true },
  speech_find: FIND,
  speech_find_data: FIND,
  speech_find_idx: FIND,
  speech_find_docsize: FIND,
  speech_find_config: FIND,
  transcript_files: { what: "哪些雲端檔案開了逐字稿", members: { owner_id: move("delete") }, backup: true },
  transcript_readers: { what: "看得到逐字稿、幫忙改稿的人", members: { member_id: move("delete"), by_id: stay() }, backup: true },
  transcript_fixes: { what: "有人改逐字稿的錯字：改了什麼、有沒有審過", members: { by_id: move("stay"), decided_by: stay() }, backup: true },
  glossary: { what: "專有名詞：正確寫法、常聽錯成什麼", members: { owner_id: move("delete", "owner_id <> ''"), by_id: stay() }, backup: true },
  yt_audio: { what: "取回來的 YouTube 聲音（永遠不刪）", files: ["audio_key"], backup: true },
  yt_small: { what: "YouTube 聲音壓小的那一份（聽課、縮小播放用）", files: ["audio_key"], backup: true },
  yt_audio_log: { what: "每一次請外面的服務取 YouTube 聲音", backup: { skip: "只看最近幾次成功或失敗" } },
  yt_pulls: { what: "正在拿、試過沒拿到聲音的 YouTube 影片", backup: { skip: "掉了只是重新試一次；拿到的聲音在 yt_audio" } },
  yt_ways: { what: "取聲音的服務現在能不能用", backup: { skip: "幾小時內的狀態" } },
};
