import { type Routes, del, get, post, put } from "../../kernel/router.ts";
import { addCenterPhoto, delSchedule, fixCenterPhoto, orderCenterPhotos, parkingLists, putSchedule, removeCenterPhoto, removeParkingList, saveCenterInfo, saveParkingList } from "./edit.ts";
import { addCenterFiles, fixCenterFile, openCenterFile, removeCenterFile } from "./files.ts";
import { centerFacts, centerLessons, centerPage, centersPage } from "./page.ts";
import { scheduleBoard } from "./schedules.ts";

export const routes: Routes = [
  get("/centers", "guest", centersPage),
  get("/centers/:id", "guest", centerPage),
  /** 主辦的教材：?kind=files 只列附件；?after=上一頁給的 next。 */
  get("/centers/:id/lessons", "guest", centerLessons),
  put("/centers/:id/info", "editor", saveCenterInfo),
  /** 課表、照片：內容就是圖檔本身。 */
  put("/centers/:id/schedules/:ym", "editor", putSchedule),
  del("/centers/:id/schedules/:ym", "editor", delSchedule),
  put("/centers/:id/photos/order", "editor", orderCenterPhotos),
  post("/centers/:id/photos/:use", "editor", addCenterPhoto),
  put("/centers/:id/photos/:pid", "editor", fixCenterPhoto),
  del("/centers/:id/photos/:pid", "editor", removeCenterPhoto),
  /** 中心自己的附件（不用開課）。 */
  post("/centers/:id/files", "editor", addCenterFiles),
  put("/centers/:id/files/:fid", "editor", fixCenterFile),
  del("/centers/:id/files/:fid", "editor", removeCenterFile),
  post("/centers/:id/files/:fid/open", "member", openCenterFile, { calm: true }),
  /** 中心編輯停車時也要看得到有哪些清單，所以不限後台。 */
  get("/parking-lists", "editor", parkingLists),
  post("/admin/parking-lists", "page:parking", saveParkingList),
  put("/admin/parking-lists/:id", "page:parking", saveParkingList),
  del("/admin/parking-lists/:id", "page:parking", removeParkingList),
  get("/admin/centers", "page:centers", centerFacts),
  get("/admin/schedules", "page:schedules", scheduleBoard),
];
