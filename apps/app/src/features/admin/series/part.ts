/** 系列後台兩頁共用的東西。 */
import { type CourseHead, HEAD_LABEL } from "@shared/gate.ts";
import type { SeriesDoc } from "@shared/studio-api.ts";

export const LIST = "/studio/series";
export const HEADS: Record<CourseHead, string> = { courses: HEAD_LABEL.courses, amway: HEAD_LABEL.amway, brands: HEAD_LABEL.brands };
export const HQ = "寰宇總部";
export const ROW_SAYS: { key: SeriesDoc["sheetTitle"]; label: string }[] = [{ key: "date", label: "日期" }, { key: "number", label: "第幾梯" }, { key: "year", label: "年" }, { key: "month", label: "年月" }, { key: "name", label: "課名" }];
export const ORDERS: { key: SeriesDoc["sheetOrder"]; label: string }[] = [{ key: "desc", label: "新的在上" }, { key: "asc", label: "舊的在上" }, { key: "manual", label: "自己排" }];
export const URLS: { key: SeriesDoc["urlMode"]; label: string }[] = [{ key: "number", label: "1、2、3" }, { key: "year", label: "年" }, { key: "month", label: "年月" }, { key: "day", label: "日期" }];
