// Her gün 06:00 UTC'de (Türkiye saatiyle 09:00) tüm listeleri kontrol eder ve yeni abonelikleri bildirir.
import { store, checkList, saveMerged } from "../lib/shared.mjs";

export default async () => {
  const t0 = Date.now();
  const st = store();
  const { blobs } = await st.list({ prefix: "lists/" });
  let lists = 0, found = 0, notified = 0;
  for (const b of blobs) {
    const l = await st.get(b.key, { type: "json" });
    if (!l || !l.tmdbKey || !(l.items || []).length) continue;
    try {
      l.subsBefore = (l.subs || []).map((s) => s.endpoint);
      const left = 25000 - (Date.now() - t0);
      if (left < 2000) break;
      const r = await checkList(st, l, { budgetMs: left - 1500 });
      await saveMerged(st, b.key, l);
      lists++; found += r.found; notified += r.notified;
    } catch (e) {
      console.error("check failed", b.key, e);
    }
  }
  console.log(`checked ${lists} lists, ${found} new subscriptions, ${notified} notifications`);
};

export const config = { schedule: "0 6 * * *" };
