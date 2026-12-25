/** 在管理中心先收好的東西，帶去新開的那一張卡。 */
import { createStore } from "@kit/store";
import type { Load } from "./imports/pour.ts";

export const carry = createStore<Load | null>(null);
