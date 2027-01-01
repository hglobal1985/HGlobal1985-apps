/** 內容的資料表。寫入由「4 編」的程式做（studio、people、media），改了一定要 bump("catalog")。 */
import { type Tables, drop, move, stay } from "../../kernel/tables.ts";

export const tables: Tables = {
  brands: { what: "品牌", files: ["logo_key", "bg_key"], backup: true },
  series: { what: "系列", units: { host_unit_id: "" }, files: ["edm_key", "cover_key"], fileLists: ["posters_json"], backup: true },
  courses: { what: "課程和教材清單", members: { by_id: move("stay"), edited_by: stay() }, files: ["edm_key", "cover_key"], fileLists: ["posters_json"], backup: true },
  course_hosts: { what: "主辦單位", units: { unit_id: "" }, backup: true },
  course_brands: { what: "課程的品牌", backup: true },
  blocks: { what: "課程裡的區塊", files: ["cover_key", "poster_key"], backup: true },
  block_brands: { what: "區塊的品牌", backup: true },
  lessons: { what: "教材", files: ["cover_key", "still_key"], backup: true },
  share_nos: { what: "分享網址後面的編號", backup: true },
  media: { what: "影片和聲音", backup: true },
  attachments: { what: "教材的檔案和連結", members: { by_id: stay() }, files: ["file_key"], backup: true },
  people: { what: "上台的人", members: { member_id: move("blank") }, backup: true },
  person_names: { what: "上台的人的每一種寫法", backup: true },
  person_photos: { what: "上台的人的照片", members: { by_id: stay() }, files: ["orig_key", "cover_key"], backup: true },
  lesson_people: { what: "每筆教材是誰分享的", backup: true },
  /** 網址兩張表的中心編號不跟著換：併掉的中心，舊網址要照原本那一堂課轉過去（members/units.ts）。 */
  slugs: { what: "網址第一段：中心、系列、人", backup: true },
  course_slugs: { what: "網址第二段：課程", backup: true },
  course_editors: { what: "小編", members: { member_id: drop("delete"), by_id: stay() }, units: { unit_id: "" }, backup: true },
  course_helpers: { what: "這一堂的幫手", members: { member_id: drop("delete"), by_id: stay() }, backup: true },
};
