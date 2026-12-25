/** 寄信給超級管理員：只有「行動大學自己沒辦法通知」的事才用（網站打不開、備份失敗）。內容不放任何會員資料。 */
import type { Ctx } from "../env.ts";
import { rows } from "../lib/db.ts";
import { taiwanTime } from "../lib/when.ts";
import { mailsOf } from "../members/contact.ts";

/** 寄出去幾封。沒有接寄信服務（本機、演練）、或沒有人填信箱時是 0。 */
export async function mailBosses(c: Ctx, subject: string, text: string): Promise<number> {
  const { EMAIL, EMAIL_FROM } = c.env;
  if (!EMAIL || !EMAIL_FROM) return 0;
  const bosses = await rows<{ id: string }>(c.roster, "SELECT DISTINCT r.member_id AS id FROM roles r JOIN persons p ON p.id = r.member_id AND p.state = 'ok' WHERE r.role = 'super_admin'");
  const emails = bosses.length ? await mailsOf(c, "id", bosses.map((x) => x.id), "網站出狀況的通知信") : {};
  let sent = 0;
  for (const to of new Set(Object.values(emails))) {
    try {
      await EMAIL.send({ from: { email: EMAIL_FROM, name: "寰宇會員中心" }, to, subject, text: `${text}\n\n時間：${taiwanTime(c.at)}\n這是系統自動寄出的通知。` });
      sent++;
    } catch (e) {
      console.error("寄信給超級管理員失敗：", (e as Error)?.name);
    }
  }
  return sent;
}
