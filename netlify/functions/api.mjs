// Sitenin API'si: /api/vapid, /api/list, /api/add, /api/remove, /api/subscribe, /api/unsubscribe, /api/test, /api/check, /api/settings
import { store, listKey, validId, now, subscriptionMap, vapid, pushAll, checkList, publicList, json } from "../lib/shared.mjs";

const cleanItem = (it) => {
  if (!it || (it.type !== "movie" && it.type !== "tv")) return null;
  const id = Number(it.id);
  if (!Number.isInteger(id) || id <= 0) return null;
  return {
    type: it.type, id,
    title: String(it.title || "").slice(0, 200) || `#${id}`,
    poster: /^\/[\w.-]+$/.test(it.poster || "") ? it.poster : "",
    year: /^\d{4}$/.test(String(it.year || "")) ? String(it.year) : "",
  };
};
const cleanSub = (s) =>
  s && typeof s.endpoint === "string" && s.endpoint.startsWith("https://") && s.endpoint.length < 1000 &&
  s.keys && typeof s.keys.p256dh === "string" && typeof s.keys.auth === "string"
    ? { endpoint: s.endpoint, keys: { p256dh: s.keys.p256dh, auth: s.keys.auth } } : null;

export default async (req) => {
  const url = new URL(req.url);
  const route = url.pathname.replace(/^\/api\/?/, "").replace(/\/$/, "");
  const st = store();
  try {
    if (req.method === "GET" && route === "vapid") {
      const v = await vapid(st, url.origin);
      return json({ publicKey: v.publicKey });
    }
    if (req.method === "GET" && route === "list") {
      const id = url.searchParams.get("id");
      if (!validId(id)) return json({ error: "bad_id" }, 400);
      const l = await st.get(listKey(id), { type: "json" });
      return json(publicList(l || { id, items: [], subs: [] }));
    }
    if (req.method !== "POST") return json({ error: "not_found" }, 404);

    const b = await req.json().catch(() => null);
    if (!b || !validId(b.id)) return json({ error: "bad_id" }, 400);
    const key = listKey(b.id);
    const l = (await st.get(key, { type: "json" })) || { id: b.id, created: now(), items: [], subs: [] };
    if (typeof b.tmdbKey === "string" && b.tmdbKey.trim() && b.tmdbKey.length < 400) l.tmdbKey = b.tmdbKey.trim();
    const extra = {};

    switch (route) {
      case "add": {
        const raw = Array.isArray(b.items) ? b.items.slice(0, 25) : [b.item];
        const its = raw.map(cleanItem).filter(Boolean);
        if (!its.length) return json({ error: "bad_item" }, 400);
        const fresh = [];
        for (const it of its) {
          if (l.items.some((x) => x.type === it.type && x.id === it.id) || fresh.some((x) => x.type === it.type && x.id === it.id)) continue;
          fresh.push(it);
        }
        if (l.items.length + fresh.length > 2000) return json({ error: "list_full" }, 400);
        for (let i = 0; i < fresh.length; i += 10) {
          await Promise.all(fresh.slice(i, i + 10).map(async (it) => {
            try { it.known = await subscriptionMap(l.tmdbKey, it.type, it.id); it.checked = now(); }
            catch (e) { it.known = null; it.checked = null; extra.warn = String(e.message || e); }
          }));
        }
        const t = now();
        l.items.unshift(...fresh.map((it) => ({ ...it, added: t, events: [] })));
        extra.added = fresh.length;
        extra.skipped = its.length - fresh.length;
        break;
      }
      case "remove": {
        const id = Number(b.tid);
        l.items = l.items.filter((x) => !(x.type === b.type && x.id === id));
        break;
      }
      case "subscribe": {
        const s = cleanSub(b.subscription);
        if (!s) return json({ error: "bad_subscription" }, 400);
        l.subs = (l.subs || []).filter((x) => x.endpoint !== s.endpoint);
        l.subs.push(s);
        if (l.subs.length > 10) l.subs = l.subs.slice(-10);
        break;
      }
      case "unsubscribe": {
        l.subs = (l.subs || []).filter((x) => x.endpoint !== b.endpoint);
        break;
      }
      case "test": {
        const r = await pushAll(st, l, {
          title: "Test bildirimi",
          body: "Bildirimler çalışıyor. Listelerinde bir değişiklik olunca haber vereceğim.",
          url: "/#liste", tag: "test",
        });
        extra.sent = r.sent;
        break;
      }
      case "check": {
        const since = typeof b.since === "string" && /^\d{4}-\d\d-\d\dT/.test(b.since) ? b.since : null;
        Object.assign(extra, await checkList(st, l, { budgetMs: 7000, since }));
        break;
      }
      case "settings": {
        if (b.notify === "group" || b.notify === "all") l.notify = b.notify;
        break;
      }
      default:
        return json({ error: "not_found" }, 404);
    }
    await st.setJSON(key, l);
    return json({ ...publicList(l), ...extra });
  } catch (e) {
    console.error(e);
    return json({ error: "server", detail: String((e && e.message) || e).slice(0, 120) }, 500);
  }
};

export const config = { path: "/api/*" };
