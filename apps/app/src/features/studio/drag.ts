/** 拖曳排序的手機 App 版：先不做，用每一筆「⋯」裡的上移、下移。網頁版（手機瀏覽器也是）看 drag.web.ts。 */
import type { RefObject } from "react";
import type { DragBox, DragHow } from "./drag-types.ts";

export const useDrag = (_box: RefObject<DragBox>, _how: DragHow): void => undefined;
