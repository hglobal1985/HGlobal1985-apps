/** 小編頁和新增面板共用的東西。 */
export const EDITORS = "/studio/editors";
export const RIGHTS = [
  { key: "create", label: "新增課程", sub: "在這個中心開新的課" },
  { key: "editOthers", label: "改別人的課程", sub: "不是自己新增的，也可以改" },
  { key: "deleteOthers", label: "刪別人的課程", sub: "不是自己新增的，也可以刪" },
] as const;
