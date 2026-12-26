import { warmParts } from "@kit/skin";
import Page from "@/features/home/page";
import { still } from "@/shell/still.ts";

export default still(Page);
export const warm = () => warmParts("home", "today", "continue");
