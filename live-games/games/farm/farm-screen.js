// المزرعة — شاشة الإعدادات: نفس شاشة روبوت التنظيف (robo-settings.js) بنصوص المزرعة وقسم «المراحل واللعب».
// تستخدمها index.html (صفحة كاملة: page/foot) وgame.html (نافذة من زر «الإعدادات»)، فالخيارات نفسها بالمكانين.
import { mountSettings } from '../robo-cleaner/robo-settings.js';
import { giftImg } from '../robo-cleaner/robo-config.js';
import { PER_COIN, LEVEL_NAMES, SOON_LEVELS, load, save, defaults, progress, liveUser } from './farm-settings.js';

const SUBS = ['مقص ومنشار وسلم', 'ألواح وماسورة وطين', 'تسوق التراكتور', 'تسوق الحاصدة', 'سلة وخط فرز', 'تسوق الشاحنة للسوق'];
// المرحلة تبقى مقفلة لين يفوز باللي قبلها
const levels = () => { const { open } = progress(), live = liveUser(); return LEVEL_NAMES.map((name, i) => ({ id: i + 1, name: (i + 1) + '. ' + name, locked: i >= open, sub: i >= open ? 'تنفتح لما تفوز بالمرحلة ' + i + (live ? ' وأنت بالبث' : '') : SUBS[i], img: 'levels/' + (i + 1) + '.webp' })); };

// o: { page, foot, onStart, onNewRound, onOpen, onChange(قيم نظيفة), test() صوت تجربة }
export function mountFarmSettings(o) {
  let cfg = load(), vol = cfg.sound || 80;
  if (o.page) { cfg.startLevel = progress().at; save(cfg); }   // كل ما فتح الشاشة: المختارة هي اللي واصل لها
  const G = window.AGPGfx, commit = () => { const v = save(cfg); if (o.onChange) o.onChange(v); };
  const ui = mountSettings({
    page: o.page, foot: o.foot, maps: levels(), mapKey: 'startLevel', comingSoon: Array.from({ length: SOON_LEVELS }, (_, k) => ['المرحلة ' + (LEVEL_NAMES.length + 1 + k), 'قريباً']), base: new URL('./', import.meta.url).href, giftImg, otherKind: true, perCoin: PER_COIN,
    text: { start: 'إعدادات المزرعة', maps: 'المراحل', more: 'تزيد الشغل', less: 'تخلّص من الشغل', perCoin: 'الكمية لكل عملة', all: 'يخلّص الكل', allTip: 'يخلّص شغل المرحلة كامل',
      other: 'هدية مو بالقائمتين: تنحسب حسب سعرها', sound: 'أصوات العدة والخطوات والهدايا' },
    cfg: () => cfg, save: commit, reset: () => { cfg = defaults(); cfg.startLevel = progress().at; vol = cfg.sound; commit(); },
    main(c, { mode, h, section, row, pills, toggle, amountInput, render, newRound }) {
      const s = section('المراحل واللعب'), unit = (inp, t) => { const d = h('div', 'rs-slider'); d.appendChild(inp); d.appendChild(h('span', null, t)); return d; };
      const set = (k) => (v) => { c[k] = v; commit(); };
      s.appendChild(row('رقم العدّاد', 'يبدأ منه عدّاد كل مرحلة وينزل للصفر', amountInput(c.startCount, set('startCount'), 10000, 10000000)));
      s.appendChild(row('اختيار سريع', null, pills([[100000, '100 ألف'], [500000, '500 ألف'], [1000000, 'مليون'], [5000000, '5 ملايين']], c.startCount, (v) => { set('startCount')(v); render(); })));
      s.appendChild(row('وقت لكل مرحلة', 'لو خلص الوقت قبل الشغل يفوز المخرّبين، وتعيد نفس المرحلة', toggle(c.timed, (v) => { set('timed')(v); render(); }, 'وقت لكل مرحلة')));
      if (c.timed) { const sub = h('div', 'rs-sub'); sub.appendChild(row('مدة المرحلة', 'النقاط تنحسب للمرحلة اللي تطول 3 دقائق أو أكثر', unit(amountInput(c.minutes, set('minutes'), 1, 30), 'دقيقة'))); s.appendChild(sub); }
      s.appendChild(row('مهلة آخر تخريب', 'بعد ما تخلص الشغل، لو خرّب أحد خلالها ترجع تكمّل', unit(amountInput(c.winWait, set('winWait'), 5, 120), 'ثانية')));
      if (mode === 'live') { const b = h('button', 'rs-btn ghost', 'أعد المرحلة بهذي الإعدادات'); b.type = 'button'; b.onclick = newRound; s.appendChild(row('', null, b)); }
    },
    onStart: () => { commit(); if (o.onStart) o.onStart(); }, onNewRound: o.onNewRound, onOpen: o.onOpen,
    sound: { get on() { return cfg.sound > 0; }, get vol() { return (cfg.sound || vol) / 100; }, test: o.test,
      set(q) { if (q.vol != null) { cfg.sound = Math.round(q.vol * 100); if (cfg.sound) vol = cfg.sound; } if (q.on != null) cfg.sound = q.on ? vol : 0; commit(); } },
    quality: { options: G ? G.OPTIONS : [['auto', 'تلقائي']], mode: () => cfg.quality, set: (m) => { cfg.quality = m; commit(); } },
  });
  return { open() { cfg = load(); ui.open('live'); }, close: ui.close, get isOpen() { return !o.page && ui.isOpen; }, get cfg() { return cfg; } };
}
