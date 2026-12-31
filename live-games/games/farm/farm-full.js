// المزرعة — ملء الشاشة. الاختيار ينحفظ (localStorage 'farm-full') وينتقل بين شاشة الإعدادات واللعبة.
// سفاري الآيباد يطلع لحاله من ملء الشاشة بالسحب لتحت أو مع الكيبورد أو تغيير الصفحة، وما فيه طريقة مضمونة تمنعه،
// فلو طلع بدون ما ينضغط الزر نرجّعه مع أول لمسة (المتصفح ما يسمح إلا داخل لمسة). لو طلع مرتين ورا بعض بسرعة = المستخدم يبي يطلع.
const D = document, E = D.documentElement, KEY = 'farm-full';
const req = E.requestFullscreen || E.webkitRequestFullscreen, exit = D.exitFullscreen || D.webkitExitFullscreen;
const APPLE = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const isFull = () => !!(D.fullscreenElement || D.webkitFullscreenElement);
export const canFull = !!req && (D.fullscreenEnabled !== false || !!D.webkitFullscreenEnabled);
let want = false, byUs = false, inAt = 0, bad = 0; try { want = localStorage.getItem(KEY) === '1'; } catch (e) {}
const keep = (v) => { want = v; bad = 0; try { localStorage.setItem(KEY, v ? '1' : '0'); } catch (e) {} };
function enter() {
  if (!canFull || isFull()) return; const back = performance.now();
  try { const p = req.call(E, { navigationUI: 'hide' }); if (p && p.catch) p.then(() => { bad = 0; }, () => { if (++bad >= 4 && performance.now() - back < 4000) want = false; }); } catch (e) { bad++; }
}
export function toggleFull() { if (isFull()) { byUs = true; keep(false); try { const p = exit.call(D); if (p && p.catch) p.catch(() => {}); } catch (e) {} } else { keep(true); enter(); } }
export function mountFull(btn, onChange) {
  btn.hidden = !canFull; if (!canFull) return;
  const ui = () => { const on = isFull(); btn.classList.toggle('on', on); btn.setAttribute('aria-pressed', String(on)); btn.setAttribute('aria-label', on ? 'الخروج من ملء الشاشة' : 'ملء الشاشة'); btn.title = btn.getAttribute('aria-label'); D.body.classList.toggle('full', on); D.body.classList.toggle('apple', APPLE); if (onChange) onChange(on); };
  const change = () => {
    if (isFull()) { inAt = performance.now(); byUs = false; if (navigator.keyboard && navigator.keyboard.lock) navigator.keyboard.lock(['Escape']).catch(() => {}); }   // كروم: Esc يوصل للعبة بدل ما يطلع من ملء الشاشة
    else { if (!byUs && (!APPLE || performance.now() - inAt < 2500)) keep(false); byUs = false; }   // الكمبيوتر: Esc أو F11 خروج يدوي
    ui();
  };
  ['fullscreenchange', 'webkitfullscreenchange'].forEach((n) => D.addEventListener(n, change));
  btn.addEventListener('click', (e) => { e.stopPropagation(); toggleFull(); btn.blur(); });
  const again = (e) => { if (want && !isFull() && !(e.target.closest && (e.target.closest('input, select, textarea') || btn.contains(e.target)))) enter(); };
  D.addEventListener('touchend', again, true); D.addEventListener('click', again, true); ui();
}
// السحب بالعصا والنظر ما يحرّك الصفحة، ويقلّل خروج سفاري من ملء الشاشة
export function lockSwipe(allow) { D.addEventListener('touchmove', (e) => { if (e.cancelable && !(e.target.closest && e.target.closest(allow))) e.preventDefault(); }, { passive: false }); }
