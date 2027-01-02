/** 產生「龍舟端午」的圖檔：node --no-warnings packages/skins/dragonboat/art.mjs（做法看 ../scenic/art.mjs）。 */
import { make } from "../scenic/art.mjs";
import { scene } from "./scene.mjs";
import { SPEC } from "./spec.ts";

await make(SPEC, scene);
