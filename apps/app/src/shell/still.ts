/**
 * 分頁的第一頁：不跟著換頁程式重畫。每按一次分頁，換頁程式都會給那一頁一組新的屬性，整頁就白白重畫一遍（首頁有四百多個元件）。
 * 這五頁都不用那些屬性；網址、資料、登入狀態變了，頁面自己會知道。
 */
import { memo, type ComponentType } from "react";

export const still = <P extends object>(Page: ComponentType<P>) => memo(Page, () => true);
