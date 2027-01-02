/** 全部的區。每一區自己的網址、工作、排程、資料表都在 domains/<名字>/index.ts。 */
import type { Domain } from "../kernel/domain.ts";
import { achieve } from "./achieve/index.ts";
import { admin } from "./admin/index.ts";
import { ai } from "./ai/index.ts";
import { albums } from "./albums/index.ts";
import { ask } from "./ask/index.ts";
import { catalog } from "./catalog/index.ts";
import { centers } from "./centers/index.ts";
import { chat } from "./chat/index.ts";
import { core } from "./core/index.ts";
import { depot } from "./depot/index.ts";
import { files } from "./files/index.ts";
import { find } from "./find/index.ts";
import { home } from "./home/index.ts";
import { imports } from "./imports/index.ts";
import { line } from "./line/index.ts";
import { lists } from "./lists/index.ts";
import { locker } from "./locker/index.ts";
import { media } from "./media/index.ts";
import { members } from "./members/index.ts";
import { notices } from "./notices/index.ts";
import { ops } from "./ops/index.ts";
import { orders } from "./orders/index.ts";
import { people } from "./people/index.ts";
import { play } from "./play/index.ts";
import { recipes } from "./recipes/index.ts";
import { reels } from "./reels/index.ts";
import { session } from "./session/index.ts";
import { share } from "./share/index.ts";
import { social } from "./social/index.ts";
import { previews } from "./previews/index.ts";
import { speech } from "./speech/index.ts";
import { stats } from "./stats/index.ts";
import { studio } from "./studio/index.ts";
import { trims } from "./trims/index.ts";
import { words } from "./words/index.ts";

// 一個名字一行：大家同時加新的也不會撞在一起。
export const domains: readonly Domain[] = [
  core,
  catalog,
  share,
  session,
  members,
  reels,
  play,
  social,
  admin,
  stats,
  ops,
  studio,
  media,
  imports,
  ai,
  ask,
  speech,
  trims,
  files,
  previews,
  people,
  chat,
  notices,
  line,
  locker,
  depot,
  home,
  find,
  centers,
  orders,
  lists,
  albums,
  recipes,
  achieve,
  words,
];
