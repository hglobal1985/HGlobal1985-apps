import { installPermDriver } from "@/lib/perm-point";
import { permKey, permPageOf } from "./contract";
import { PermMarker } from "./marker";
import { openSheet, permState, permSubscribe, permVersion } from "./store";

/**
 * 把行動大學的權限規則接到共用元件（packages/ui/src/lib/perm-point.tsx）。app/_layout.tsx 最上面 import 這個檔案一次就生效。
 * 鎖住的頁面（備份還原、職務指派…）不參與：那些頁面固定只有超級管理員，沒有東西可以分配。
 */
installPermDriver({
  subscribe: permSubscribe,
  version: permVersion,
  managed: (route) => {
    const page = permPageOf(route);
    return !!page && page.kind !== "locked";
  },
  key: permKey,
  hidden: (route, id) => permState().hidden.has(`${route}#${id}`),
  editing: (route) => permState().editing === route,
  readOnly: (route) => permState().mine?.pages[permPageOf(route)?.route ?? ""] === "view",
  closed: (route) => permState().mine?.pages[permPageOf(route)?.route ?? ""] === "none",
  marker: (route, title, points) => <PermMarker route={route} title={title} points={points} />,
  ask: (route, point, run) => openSheet({ type: "ask", route, point, run }),
});
