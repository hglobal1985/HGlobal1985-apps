import type { Couple } from "../../../../launch/src/contract/admin";

/** 找這個人所在的那一對夫妻：會員用會員編號比對，上台者（未註冊）用名字比對。 */
export function findCouple(items: Couple[], who: { name: string; legalName?: string | null; memberId?: string | null }): { couple: Couple; partner: string } | null {
  const names = [who.name, who.legalName ?? ""].map((x) => x.trim()).filter(Boolean);
  for (const c of items) {
    for (const [me, other] of [[c.a, c.b], [c.b, c.a]] as const) {
      // 會員：編號相同就是他；夫妻名單上那一側還沒連到會員編號時，名字（暱稱或真實姓名）相同也算。
      const hit = who.memberId && me.memberId ? me.memberId === who.memberId : !me.memberId && names.includes(me.name.trim());
      if (hit) return { couple: c, partner: other.short || other.name };
    }
  }
  return null;
}
