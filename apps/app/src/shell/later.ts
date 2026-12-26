/** 畫面好了以後才需要的（手機 App 版）。網頁版是 later.web.ts。 */
import { watchBadgeLook } from "./badge-look.ts";

export const later = (): void => watchBadgeLook();
