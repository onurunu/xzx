// Ortak sunucu kodu: depolama (Netlify Blobs), TMDB sorgusu, fark bulma, web push.
import { getStore } from "@netlify/blobs";
import webpush from "web-push";

export const PRIO = ["TR", "US", "DE", "NL"];
export const store = () => getStore({ name: "nerede-izlenir", consistency: "strong" });
export const listKey = (id) => `lists/${id}`;
export const validId = (id) => typeof id === "string" && /^[a-z0-9-]{16,64}$/.test(id);
export const now = () => new Date().toISOString();

let dn = null;
try { dn = new Intl.DisplayNames(["tr"], { type: "region" }); } catch { dn = null; }
export const cname = (c) => { try { return (dn && dn.of(c)) || c; } catch { return c; } };

// Abonelik sayılan platformlar. TMDB'deki ad varyantları (reklamlı paketler vb.) tek bir platformda toplanır;
// kiralama mağazaları ("Apple TV Store", "Amazon Video") ve "... Amazon Channel" gibi kanal eklentileri sayılmaz.
export const PLATFORMS = [
  ["netflix", "Netflix", /^netflix( (basic|standard) with ads| kids)?$/i],
  ["hbomax", "HBO Max", /^(hbo max|max)$/i],
  ["prime", "Amazon Prime Video", /^amazon prime video( with ads)?$/i],
  ["disney", "Disney+", /^disney ?(\+|plus)$/i],
  ["appletv", "Apple TV", /^apple tv ?(\+|plus)?$/i],
  ["mubi", "MUBI", /^mubi$/i],
];
export const platformOf = (name) => {
  const n = String(name || "").trim();
  const p = PLATFORMS.find(([, , re]) => re.test(n));
  return p ? [p[0], p[1]] : null;
};
// Eski biçimde saklanmış bir abonelik haritasını da ({ TR: { "8": "Netflix" } }) yeni biçime çevirir.
export function canonKnown(known) {
  if (!known) return known;
  const out = {};
  for (const [c, ps] of Object.entries(known)) {
    for (const name of Object.values(ps || {})) {
      const p = platformOf(name);
      if (p) (out[c] ||= {})[p[0]] = p[1];
    }
  }
  return out;
}

// TMDB'den bir başlığın ülke bazında ABONELİK (flatrate) platformlarını getirir; yalnızca PLATFORMS sayılır.
// Dönen biçim: { TR: { netflix: "Netflix" }, US: { hbomax: "HBO Max" }, ... }
export async function subscriptionMap(key, type, id) {
  if (!key) throw new Error("tmdb_key_missing");
  const u = new URL(`https://api.themoviedb.org/3/${type}/${id}/watch/providers`);
  const headers = { accept: "application/json" };
  if (key.startsWith("eyJ")) headers.Authorization = "Bearer " + key;
  else u.searchParams.set("api_key", key);
  const r = await fetch(u, { headers });
  if (!r.ok) throw new Error("tmdb_" + r.status);
  const j = await r.json();
  const out = {};
  for (const [c, v] of Object.entries(j.results || {})) {
    if (!/^[A-Z]{2}$/.test(c)) continue;
    for (const p of (v && v.flatrate) || []) {
      const k = platformOf(p.provider_name);
      if (k) (out[c] ||= {})[k[0]] = k[1];
    }
  }
  return out;
}

const rank = (c) => { const i = PRIO.indexOf(c); return i < 0 ? 99 : i; };
export const sortPairs = (a) =>
  a.sort((x, y) => rank(x[0]) - rank(y[0]) || cname(x[0]).localeCompare(cname(y[0]), "tr") || x[1].localeCompare(y[1], "tr"));

// Önceki duruma göre yeni çıkan [ülke, platform] çiftleri.
export function diff(known, cur) {
  const added = [];
  for (const [c, ps] of Object.entries(cur || {}))
    for (const [pid, name] of Object.entries(ps)) if (!(known && known[c] && known[c][pid])) added.push([c, name]);
  return sortPairs(added);
}

export function message(item, added) {
  const by = new Map();
  for (const [c, n] of added) { if (!by.has(c)) by.set(c, []); by.get(c).push(n); }
  const parts = [...by].map(([c, ns]) => `${cname(c)}: ${ns.join(", ")}`);
  const body = parts.slice(0, 3).join(" · ") + (parts.length > 3 ? ` · +${parts.length - 3} ülke daha` : "");
  const title = by.has("TR") ? `${item.title} Türkiye'de abonelikle izlenebilir` : `${item.title}: yeni ülkede abonelik`;
  return { title, body, url: `/#${item.type}-${item.id}`, tag: `${item.type}-${item.id}`, short: item.title };
}

// Listeler: 1 = Türkiye'de abonelikte, 2 = yalnızca yurt dışında abonelikte, 3 = hiçbir yerde abonelikte değil, 0 = henüz bilinmiyor.
export const groupOf = (known) =>
  !known ? 0 : known.TR && Object.keys(known.TR).length ? 1 : Object.keys(known).length ? 2 : 3;

export function summary(known) {
  if (!known) return null;
  const cs = Object.keys(known);
  const order = cs.filter((c) => c !== "TR").sort((a, b) => rank(a) - rank(b) || cname(a).localeCompare(cname(b), "tr"));
  return {
    n: cs.length,
    tr: known.TR ? Object.values(known.TR) : [],
    top: order.slice(0, 3).map((c) => [c, Object.values(known[c])]),
  };
}

export function groupMessage(item, to, cur) {
  const s = summary(cur);
  const url = `/#${item.type}-${item.id}`, tag = `${item.type}-${item.id}`;
  if (to === 1) {
    return {
      title: `${item.title} artık Türkiye'de abonelikte`,
      body: `Türkiye: ${s.tr.join(", ")}` + (s.n > 1 ? ` · toplam ${s.n} ülkede` : ""),
      url, tag, short: `${item.title} (Türkiye)`,
    };
  }
  const parts = s.top.map(([c, ns]) => `${cname(c)}: ${ns.join(", ")}`);
  return {
    title: `${item.title} aboneliğe girdi`,
    body: parts.join(" · ") + (s.n > s.top.length ? ` · +${s.n - s.top.length} ülke` : "") + " (Türkiye'de henüz yok)",
    url, tag, short: `${item.title} (yurt dışı)`,
  };
}

// VAPID anahtarları ilk kullanımda üretilir ve Blobs'ta saklanır; ayar gerektirmez.
export async function vapid(st, origin) {
  let v = await st.get("vapid", { type: "json" });
  if (!v || !v.publicKey) {
    const k = webpush.generateVAPIDKeys();
    v = { publicKey: k.publicKey, privateKey: k.privateKey, subject: origin && origin.startsWith("https://") ? origin : "mailto:bildirim@nerede-izlenir.app" };
    await st.setJSON("vapid", v);
    v = (await st.get("vapid", { type: "json" })) || v;
  }
  return v;
}

// Listedeki tüm cihazlara bildirim gönderir; geçersizleşen abonelikleri siler.
export async function pushAll(st, list, payload) {
  const subs = list.subs || [];
  if (!subs.length) return { sent: 0 };
  const v = await vapid(st);
  const keep = [];
  let sent = 0;
  for (const s of subs) {
    try {
      await webpush.sendNotification(s, JSON.stringify(payload), {
        TTL: 86400,
        urgency: "normal",
        vapidDetails: { subject: v.subject, publicKey: v.publicKey, privateKey: v.privateKey },
      });
      sent++; keep.push(s);
    } catch (e) {
      if (e && (e.statusCode === 404 || e.statusCode === 410)) continue;
      console.error("push failed", e && e.statusCode, e && e.body);
      keep.push(s);
    }
  }
  list.subs = keep;
  return { sent };
}

const lastTry = (it) => String(it.checked || it.tried || "");

// Listenin başlıklarını en uzun süredir kontrol edilmeyenden başlayarak, zaman bütçesi içinde kontrol eder.
// since: yalnızca bu zamandan önce kontrol edilmiş başlıklara bakılır (parça parça kontrol için).
// list nesnesini yerinde günceller.
export async function checkList(st, list, { budgetMs = 8000, conc = 10, since = null } = {}) {
  const t0 = Date.now();
  const cut = since || new Date(t0 + 1000).toISOString();
  const todo = (list.items || []).filter((it) => lastTry(it) < cut).sort((a, b) => lastTry(a).localeCompare(lastTry(b)));
  const mode = list.notify === "all" ? "all" : "group";
  const msgs = [];
  let found = 0, done = 0;
  for (let i = 0; i < todo.length; i += conc) {
    if (Date.now() - t0 > budgetMs) break;
    await Promise.all(todo.slice(i, i + conc).map(async (it) => {
      try {
        const cur = await subscriptionMap(list.tmdbKey, it.type, it.id);
        const first = it.known == null;
        const old = canonKnown(it.known);
        const added = first ? [] : diff(old, cur);
        const gOld = groupOf(old), gNew = groupOf(cur);
        it.known = cur; it.checked = now(); delete it.err; delete it.tried;
        if (added.length) {
          found += added.length;
          it.events = [{ t: it.checked, a: added }, ...(it.events || [])].slice(0, 5);
        }
        if (first) return;
        if (mode === "all" && added.length) msgs.push(message(it, added));
        else if (mode === "group" && gOld > 0 && gNew < gOld) msgs.push(groupMessage(it, gNew, cur));
      } catch (e) {
        it.err = String((e && e.message) || e).slice(0, 80);
        it.tried = now();
      }
      done++;
    }));
  }
  let notified = 0;
  if (msgs.length && msgs.length <= 3) {
    for (const m of msgs) notified += (await pushAll(st, list, m)).sent;
  } else if (msgs.length) {
    notified += (await pushAll(st, list, {
      title: `${msgs.length} filmin durumu değişti`,
      body: msgs.slice(0, 4).map((m) => m.short).join(" · ") + (msgs.length > 4 ? ` · +${msgs.length - 4}` : ""),
      url: "/#liste", tag: "ozet",
    })).sent;
  }
  list.lastRun = now();
  return { found, changed: msgs.length, notified, checked: done, remaining: todo.length - done, since: cut };
}

// Kontrol sırasında listeye eklenen/çıkarılanları kaybetmemek için kaydetmeden önce birleştirir.
export async function saveMerged(st, key, checked) {
  const fresh = await st.get(key, { type: "json" });
  if (!fresh) return;
  const byId = new Map((checked.items || []).map((x) => [`${x.type}-${x.id}`, x]));
  fresh.items = (fresh.items || []).map((x) => {
    const c = byId.get(`${x.type}-${x.id}`);
    return c ? { ...x, known: c.known, checked: c.checked, events: c.events, err: c.err, tried: c.tried } : x;
  });
  const gone = new Set((checked.subsBefore || []).filter((e) => !(checked.subs || []).some((s) => s.endpoint === e)));
  fresh.subs = (fresh.subs || []).filter((s) => !gone.has(s.endpoint));
  fresh.lastRun = checked.lastRun;
  await st.setJSON(key, fresh);
}

export function publicList(l) {
  return {
    id: l.id,
    devices: (l.subs || []).length,
    hasKey: !!l.tmdbKey,
    lastRun: l.lastRun || null,
    notify: l.notify === "all" ? "all" : "group",
    items: (l.items || []).map(({ type, id, title, poster, year, added, checked, known, events, err }) =>
      { const k = canonKnown(known); return { type, id, title, poster, year, added, checked, err, g: groupOf(k), sum: summary(k), events: (events || []).slice(0, 2) }; }),
  };
}

export const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
