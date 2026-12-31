/**
 * المزرعة — قيم الإعدادات (الافتراضي، التنظيف، الحفظ). الشاشة نفسها بـ farm-screen.js على شاشة روبوت التنظيف (robo-settings.js).
 * الحفظ بـ localStorage 'farm-settings'. أسماء الهدايا وصورها من games/robo-cleaner/robo-config.js، وكميتها هنا من سعرها: كل عملة = PER_COIN.
 */
import { DEF_SABOTAGE, DEF_HELP } from '../robo-cleaner/robo-config.js';

export const LEVEL_NAMES = ['تقليم البستان', 'تصليح السياج والساقية', 'الحراثة والزراعة', 'حصاد القمح', 'قطف الثمار وفرزها', 'توصيل المحصول'];
export const SOON_LEVELS = 3;   // مراحل قادمة: تطلع «قريباً» بشاشة الإعدادات وبشاشة نهاية المراحل
export const PER_COIN = 1000;
// أسعار الهدايا الافتراضية بالعملات (robo-cleaner/gifts/catalog.json). الأسد يبقى «الكل»
const COINS = { 5269: 1, 5924: 100, 7168: 500, 8972: 1000, 10668: 1500, 5655: 1, 5660: 100, 11491: 1000, 11046: 1000, 6820: 2150, 6369: 29999 };
const giftOf = (g, kind) => { const coins = COINS[g.ids[0]] || 0; return { gid: g.ids[0], label: g.label, amount: g.amount === 'all' ? 'all' : coins * PER_COIN || g.amount, coins, kind, img: g.img, names: g.names }; };
const KEY = 'farm-settings', MAX = 1e8;

// التقدّم بالمراحل (بدون مدة انتهاء ولا يتأثر بـ«رجّع الافتراضي»)، منفصل بين اللعب بدون بث والبث:
//   بدون بث (ومعه غرفة الجوالات): 'farm-progress' = { open, at }
//   مع بث: 'farm-progress-live' = { <حساب البث>: { open, at } }، وما ينحسب فيه إلا اللي صار والبث متصل فعلاً (farm-game.js)
// open = أعلى مرحلة مفتوحة، at = المرحلة اللي واصل لها (بالبث: آخر مرحلة وصلها بآخر بث). بعد ما يخلص الست ترجع 1 والكل يبقى مفتوح
const PROG = 'farm-progress', PROG_LIVE = 'farm-progress-live', LINK = 'agp:agp-stream-connection';
const read = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }, write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
// حساب البث المربوط الحين، أو '' لو ما فيه بث
export function liveUser() { const c = read(LINK); if (!c || !c.username || c.platform === 'phone') return ''; return (c.platform === 'kick' || c.platform === 'twitch' ? c.platform : 'tiktok') + ':' + String(c.username).replace(/^@/, '').toLowerCase(); }
export function progress(key = liveUser()) {
  const p = key ? (read(PROG_LIVE) || {})[key] : read(PROG);
  const lim = (x, hi) => Math.min(hi, Math.max(1, Math.round(Number(x)) || 1)), open = lim(p && p.open, LEVEL_NAMES.length); return { open, at: lim(p && p.at, open) };
}
function put(key, v) { if (!key) return write(PROG, v); const all = read(PROG_LIVE) || {}; delete all[key]; all[key] = v; for (const k of Object.keys(all).slice(0, -8)) delete all[k]; write(PROG_LIVE, all); }
// فوز بالمرحلة i (من 1): يفتح اللي بعدها
export function levelWon(i, key = liveUser()) {
  const p = progress(key), last = i >= LEVEL_NAMES.length, open = Math.max(p.open, last ? i : i + 1); put(key, { open, at: last ? 1 : key ? i + 1 : Math.max(p.at, i + 1) });
}
// بدا المرحلة i بالبث: هي اللي يكمّل منها بالبث الجاي
export function levelReached(i, key) { if (!key) return; const p = progress(key); put(key, { open: Math.max(p.open, i), at: i }); }
// اللعبة المحفوظة بالنص: وحدة بدون بث، ووحدة للبث
const FRESH = 3 * 3600e3;
export const saveKey = (key) => (key ? 'farm-save-live' : 'farm-save');
export function savedRun(key = liveUser()) { const s = read(saveKey(key)); return s && s.v === 3 && (s.u || '') === key && Date.now() - s.t < FRESH && LEVEL_NAMES[s.i] && s.i < progress(key).open ? s : null; }

export function defaults() {
  return { v: 3, startLevel: 1, timed: true, minutes: 10, winWait: 15, startCount: 1000000, quality: 'auto', sound: 80,
    gifts: [...DEF_SABOTAGE.map(g => giftOf(g, 'bad')), ...DEF_HELP.map(g => giftOf(g, 'good'))],
    follow: { on: true, kind: 'bad', amount: 1000 },
    likes: { on: true, kind: 'good', per: 100, amount: 1000 },
    share: { on: true, kind: 'good', amount: 1000 },
    other: { on: true, kind: 'good', perCoin: PER_COIN } };
}
// الشكل القديم (v1): follow: 'bad' وfollowAmt... المشاركة كانت مقفلة لأنها ما كانت توصل أصلاً، فتاخذ الافتراضي الجديد
function upgrade(v) {
  if (v.v === 3) return v; if (v.v === 2 || typeof v.follow !== 'string') return perCoin(v);
  const o = (k) => ({ on: v[k] !== 'off', kind: v[k] === 'off' ? undefined : v[k], amount: v[k + 'Amt'] });
  return perCoin(Object.assign({}, v, { v: 2, follow: o('follow'), likes: Object.assign(o('likes'), { per: v.likesPer }), share: v.share === 'off' ? undefined : o('share'), other: Object.assign(o('other'), { perCoin: v.perCoin }) }));
}
// v2 ← v3: كل عملة صارت 1,000 (كانت 100) والمدة 10 دقايق (كانت 5)، فالقيم المحفوظة عند المذيع تتحدّث مرة وحدة
function perCoin(v) {
  if (!v || !Object.keys(v).length) return v; const o = Object.assign({}, v, { v: 3 }); if (Number(o.minutes) === 5) o.minutes = 10;
  if (Array.isArray(o.gifts)) o.gifts = o.gifts.map(g => { const c = g && (Number(g.coins) || COINS[g.gid]); return c ? Object.assign({}, g, { coins: c, amount: g.amount === 'all' ? 'all' : c * PER_COIN }) : g; });
  if (o.other && typeof o.other === 'object') o.other = Object.assign({}, o.other, { perCoin: PER_COIN }); return o;
}
export function sanitize(v) {
  const d = defaults(); v = upgrade(v || {});
  const n = (x, def, lo = 1, hi = MAX) => { const k = Math.round(Number(x)); return x != null && x !== '' && Number.isFinite(k) ? Math.min(hi, Math.max(lo, k)) : def; };
  const inter = (k) => { const s = v[k], e = d[k]; if (!s || typeof s !== 'object') return e;
    const o = { on: typeof s.on === 'boolean' ? s.on : e.on, kind: s.kind === 'good' || s.kind === 'bad' ? s.kind : e.kind }; for (const q of ['amount', 'per', 'perCoin']) if (q in e) o[q] = n(s[q], e[q]); return o; };
  const Q = window.AGPGfx ? window.AGPGfx.OPTIONS : [['auto']];
  return { v: 3, startLevel: n(v.startLevel, 1, 1, progress().open), timed: typeof v.timed === 'boolean' ? v.timed : d.timed, minutes: n(v.minutes, d.minutes, 1, 30), winWait: n(v.winWait, d.winWait, 5, 120),
    startCount: n(v.startCount, d.startCount, 10000, 10000000), quality: Q.some(o => o[0] === v.quality) ? v.quality : d.quality, sound: n(v.sound, d.sound, 0, 100),
    follow: inter('follow'), likes: inter('likes'), share: inter('share'), other: inter('other'),
    gifts: Array.isArray(v.gifts) ? v.gifts.filter(g => g && Number(g.gid) && g.label).map(g => { const kind = g.kind === 'bad' ? 'bad' : 'good';
      return { gid: Number(g.gid), label: String(g.label).slice(0, 60), kind, amount: g.amount === 'all' && kind === 'good' ? 'all' : n(g.amount, 1000), coins: Number(g.coins) || 0,
        img: g.img ? String(g.img) : '', url: g.url ? String(g.url) : '', names: Array.isArray(g.names) ? g.names.map(String) : [String(g.label)] }; }) : d.gifts };
}
export function load() { try { return sanitize(JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { return defaults(); } }
export function save(v) { v = sanitize(v); try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) {} return v; }
