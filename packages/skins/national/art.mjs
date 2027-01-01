/** 產生「雙十國慶」的圖檔：node --no-warnings packages/skins/national/art.mjs（做法看 ../scenic/art.mjs）。 */
import { make } from "../scenic/art.mjs";
import { scene } from "./scene.mjs";
import { SPEC } from "./spec.ts";

await make(SPEC, scene);
