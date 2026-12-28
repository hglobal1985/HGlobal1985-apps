/** 小編頁和新增面板共用的東西。 */
export const EDITORS = "/studio/editors";
export const RIGHTS = [
  { key: "create", label: "新增課程", sub: "在這個中心開新的課" },
  { key: "editOthers", label: "改別人的課程和中心頁", sub: "不是自己新增的也可以改；中心頁的地址、課表、照片也可以改" },
  { key: "deleteOthers", label: "刪別人的課程", sub: "不是自己新增的，也可以刪" },
] as const;
