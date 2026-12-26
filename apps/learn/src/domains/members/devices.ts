/** 會員用過哪些裝置：每位最多 8 種，同一種一小時記一次。只有超級管理員看得到，用來查「誰的手機有問題」。 */
import { cleanDeviceRaw, describeDevice, DEVICE_EVERY_MS, deviceKey, type DeviceInfo, type MemberDevice, MEMBER_DEVICES_MAX } from "../../../../../packages/shared/src/device.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { parse, rows, st, write } from "../../kernel/db.ts";
import { get, post, type Routes } from "../../kernel/router.ts";
import { iso } from "../../shared.ts";

async function note(c: Ctx): Promise<{ ok: true }> {
  // 用別人的身分看的時候，這支手機不是他的
  if (c.viewing) return { ok: true };
  const raw = cleanDeviceRaw(await c.body());
  if (!raw) return { ok: true };
  const info = describeDevice(raw);
  const me = c.me.id;
  c.after(
    write(c.db, [
      st(
        c.db,
        "INSERT INTO member_devices (member_id, device, info_json, first_at, last_at) VALUES (?1, ?2, ?3, ?4, ?4) ON CONFLICT(member_id, device) DO UPDATE SET info_json = excluded.info_json, last_at = excluded.last_at WHERE last_at < ?5",
        me, deviceKey(info), JSON.stringify(info), c.now, iso(c.ms - DEVICE_EVERY_MS),
      ),
      st(c.db, "DELETE FROM member_devices WHERE member_id = ?1 AND device NOT IN (SELECT device FROM member_devices WHERE member_id = ?1 ORDER BY last_at DESC LIMIT ?2)", me, MEMBER_DEVICES_MAX),
    ]),
    "記下用哪一種裝置",
  );
  return { ok: true };
}
async function list(c: Ctx): Promise<{ list: MemberDevice[] }> {
  const all = await rows<{ info_json: string; first_at: string; last_at: string }>(c.db, "SELECT info_json, first_at, last_at FROM member_devices WHERE member_id = ? ORDER BY last_at DESC", c.params.id!);
  return { list: all.map((r) => ({ ...parse<DeviceInfo>(r.info_json, {} as DeviceInfo), firstAt: r.first_at, lastAt: r.last_at })) };
}
export const deviceRoutes: Routes = [post("/members/device", "member", note, { calm: true }), get("/members/:id/devices", "super", list)];
