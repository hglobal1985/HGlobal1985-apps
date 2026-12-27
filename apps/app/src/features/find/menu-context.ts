/** 找課頁裡每一張封面都要用到的：動作引擎、版面、按住先看一眼。 */
import { createContext, useContext } from "react";
import type { HeadKey } from "@shared/gate.ts";
import type { MenuTile } from "@shared/walk/find.ts";
import type { Glide } from "./glide-types.ts";
import type { Shape } from "./menu-shape.ts";

/** by：finger 手指還按著；mouse 用滑鼠打開的，留著讓人點。 */
export type PeekAt = { tile: MenuTile; head: HeadKey; by: "finger" | "mouse" };
export type MenuTools = { glide: Glide; shape: Shape; peek: (at: PeekAt) => void };
export const MenuContext = createContext<MenuTools | null>(null);
export const useMenu = (): MenuTools => useContext(MenuContext)!;
