/** 產生「月圓中秋」的圖檔：node --no-warnings packages/skins/moon/art.mjs（做法看 ../scenic/art.mjs）。 */
import { make } from "../scenic/art.mjs";
import { scene } from "./scene.mjs";
import { SPEC } from "./spec.ts";

await make(SPEC, scene);
