/**
 * إعلان «الآيدي صار بالحروف» بالرئيسية (index.html) ومكتبة الألعاب (games.html): أنواع الآيدي المميز
 * (عربي، إنجليزي، أرقام) تتبدّل قدامه بشاراتها الحقيقية (js/agp-premium-id.js)، والفئات الخمس بأسعارها.
 *
 *  - يطلع مرة وحدة بكل دخول للموقع: ما يتكرر مع التنقل بين الصفحات والألعاب، ويرجع يطلع لما يفتح الموقع من
 *    جديد (sessionStorage). واللي يخلي التبويب مفتوح دايم (الجوال) يعتبر دخول جديد بعد 6 ساعات (VISIT_MS).
 *  - الأسعار والكمية من المتجر نفسه (/api/store): الفئة اللي نفدت ما تنعرض، ولو نفدت كلها ما يطلع الإعلان.
 *  - window.AGPPromoTurn = Promise<boolean>: true لو بيطلع بهالصفحة، فالإعلان اليومي (js/agp-daily-notice.js)
 *    يأجل نفسه للصفحة الجاية بدل ما تطلع نافذتين ورا بعض. لازم ينحمل قبله.
 *
 * للمعاينة بدون ما ينحفظ: index.html?notice=premium-id-preview
 */
(function () {
    'use strict';

    var SEEN_KEY = 'agp:notice:premium-id-letters-2026-12';
    var VISIT_MS = 6 * 3600 * 1000;
    var STORE_URL = 'frames.html#ids';
    var SWAP_MS = 2600;
    var A = window.AGPAuth, P = window.AGPPremiumId;
    var preview = /[?&]notice=premium-id-preview\b/.test(location.search);

    // مثال كل فئة بالقائمة، والأمثلة اللي تتبدّل فوق
    var EXAMPLE = { 1: 'A', 2: 'A7', 3: 'KSA', 4: 'محمد', 5: 'AYMAN' };
    var KINDS = [
        { cls: 'ar', name: 'حروف عربية', ids: ['محمد', 'م', 'سعد', 'م7'] },
        { cls: 'en', name: 'حروف إنجليزية', ids: ['KSA', 'A7', 'K', 'AYMAN'] },
        { cls: 'no', name: 'أرقام', ids: ['777', '7', '99', '2026'] }
    ];

    // التخزين مقفول = نعتبره شافه (وإلا يطلع مع كل صفحة)
    function seen() { try { return Date.now() - Number(sessionStorage.getItem(SEEN_KEY) || 0) < VISIT_MS; } catch (e) { return true; } }
    function saveSeen() { try { sessionStorage.setItem(SEEN_KEY, String(Date.now())); } catch (e) {} }

    /** الفئات المتوفرة للبيع من الفردي للخماسي، أو null. */
    function tiers() {
        return A.request('/api/store').then(function (r) {
            var list = r && r.success && r.enabled ? r.products.filter(function (x) { return /^pid:[1-5]$/.test(x.key) && x.pidTier && !x.soldOut; }) : [];
            return list.length ? list.sort(function (a, b) { return a.pidTier - b.pidTier; }) : null;
        });
    }
    function decide() {
        if (!A || !A.request || !P || (!preview && (seen() || window.AGPNewGameTurn)))   // تبويب اللعبة الجديدة (js/agp-farm-notice.js) له الدور
            return Promise.resolve(null);
        return tiers().catch(function () { return null; });
    }

    var CSS = '' +
        '.agp-pn-bg{position:fixed;inset:0;z-index:9000;display:flex;align-items:center;justify-content:center;padding:16px;direction:rtl;background:rgba(6,4,16,.84);animation:agpPnFade .25s ease both;transition:opacity .2s}' +
        '.agp-pn-bg.is-out{opacity:0}' +
        '.agp-pn{position:relative;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);width:min(920px,100%);max-height:calc((100vh - 32px)/var(--z,1));max-height:calc((100dvh - 32px)/var(--z,1));' +
            'overflow:hidden auto;border-radius:28px;background:#1a1236;color:#fff;box-shadow:0 0 0 1px rgba(190,165,255,.32),0 40px 90px -30px #000;animation:agpPnIn .5s cubic-bezier(.2,1.1,.3,1) both}' +
        '.agp-pn-txt{display:flex;flex-direction:column;justify-content:center;padding:32px;text-align:right}' +
        '.agp-pn h2{font:700 2.2rem/1.35 var(--f-display);color:#fff}' +
        '.agp-pn-msg{margin-top:6px;font-size:1.05rem;line-height:1.75;color:#d9cdf8;text-wrap:pretty}' +
        '.agp-pn-list{list-style:none;margin:16px 0 0;padding:0}' +
        '.agp-pn-list li{display:flex;align-items:baseline;gap:12px;padding:7px 0;border-top:1px solid rgba(190,165,255,.16)}' +
        '.agp-pn-list li:first-child{border-top:0}' +
        '.agp-pn-ex{flex:none;width:92px;display:flex}' +
        '.agp-pn-ty{flex:1;color:#efe8ff;font-weight:700}.agp-pn-ty small{margin-inline-start:4px;font-size:.88rem;font-weight:500;color:#b9a9e4}' +
        '.agp-pn-pr{font:700 1.08rem var(--f-num);font-variant-numeric:tabular-nums;color:#fff;white-space:nowrap}.agp-pn-pr small{font:600 .82rem var(--f-ui);color:#d9cdf8}' +
        '.agp-pn-go.btn{margin-top:18px;background:#fff;color:#3b2187;border-color:#fff;box-shadow:0 14px 30px -14px rgba(150,115,255,.9)}' +
        '.agp-pn-note{margin-top:10px;text-align:center;font-size:.95rem;color:#d9cdf8}' +
        // المسرح: ثلاث شارات كبيرة، كل وحدة نوع
        '.agp-pn-st{position:relative;min-height:480px;overflow:hidden;display:flex;flex-direction:column;align-items:center;justify-content:space-evenly;padding:22px;background:radial-gradient(80% 62% at 50% 46%,#7a56e0,#4a2ca6 60%,#331c7c)}' +
        '.agp-pn-k{display:grid;justify-items:center;gap:12px;animation:agpPnPop .6s cubic-bezier(.2,1.5,.4,1) both}' +
        '.agp-pn-k.ar{transform-origin:50% 50%;animation-delay:.2s;margin-inline-start:-14%}.agp-pn-k.en{animation-delay:.38s;margin-inline-start:16%}.agp-pn-k.no{animation-delay:.56s;margin-inline-start:-14%}' +
        '.agp-pn-b{display:flex;font-size:30px;transition:opacity .22s,transform .22s}' +
        '.agp-pn-b.is-sw{opacity:0;transform:translateY(8px) scale(.92)}' +
        '.agp-pn-k>span{font:700 1rem var(--f-ui);color:#fff}' +
        '.agp-pn .agp-pn-x{position:absolute;top:14px;left:14px;z-index:5;border-radius:50%;background:#fff;color:#3b2187}' +
        '.agp-pn :focus-visible{outline-color:#cdb8ff}' +
        '@keyframes agpPnFade{from{opacity:0}}' +
        '@keyframes agpPnIn{from{opacity:0;transform:translateY(24px) scale(.96)}}' +
        '@keyframes agpPnPop{from{opacity:0;transform:scale(.5)}}' +
        // الجوال: الشارات فوق جنب بعض بصفين، والكلام تحتها
        '@media (max-width:760px) and (min-height:481px),(max-width:599px){.agp-pn{grid-template-columns:minmax(0,1fr);width:min(440px,100%)}' +
            '.agp-pn-st{order:-1;min-height:0;height:212px;flex-flow:row wrap;justify-content:space-evenly;align-content:space-evenly;padding:14px 12px}' +
            '.agp-pn-k,.agp-pn-k.ar,.agp-pn-k.en,.agp-pn-k.no{gap:6px;margin:0}.agp-pn-k.ar{flex-basis:100%}.agp-pn-k.en,.agp-pn-k.no{flex-basis:46%}.agp-pn-b{font-size:18px}.agp-pn-k.ar .agp-pn-b{font-size:23px}.agp-pn-k>span{font-size:.9rem}' +
            '.agp-pn-txt{padding:16px 20px 18px}.agp-pn h2{font-size:1.6rem}.agp-pn-msg{margin-top:2px;font-size:.98rem;line-height:1.65}.agp-pn-list{margin-top:8px}.agp-pn-list li{padding:5px 0}.agp-pn-go.btn{margin-top:10px}.agp-pn-note{margin-top:8px;font-size:.9rem}}' +
        // جوال قصير: الشارات صف واحد عشان الزر يبان بدون سحب
        '@media (max-width:599px) and (max-height:740px){.agp-pn-st{height:104px;flex-wrap:nowrap;padding:12px 56px 10px 10px}.agp-pn-st .agp-pn-k{flex-basis:auto!important}.agp-pn-k .agp-pn-b,.agp-pn-k.ar .agp-pn-b{font-size:12px}.agp-pn-k .agp-pid-tag{display:none}.agp-pn-k>span{font-size:.78rem}.agp-pn .agp-pn-x{left:auto;right:10px;top:10px}.agp-pn-list li{padding:3px 0}.agp-pn-txt{padding:12px 18px 14px}}' +
        '@media (min-width:600px) and (max-height:560px){.agp-pn-st{min-height:300px}.agp-pn-b{font-size:20px}.agp-pn-k{gap:6px}.agp-pn-txt{padding:14px 22px}.agp-pn h2{font-size:1.4rem}.agp-pn-msg{font-size:.95rem;line-height:1.5}.agp-pn-list{margin-top:6px}.agp-pn-list li{padding:1px 0}.agp-pn-go.btn{--h:44px;margin-top:8px}.agp-pn-note{display:none}}' +
        '@media (prefers-reduced-motion:reduce){.agp-pn-bg,.agp-pn,.agp-pn *{animation:none!important;transition:none!important}}';

    function digits(t) { return t === 1 ? 'خانة وحدة' : t === 2 ? 'خانتين' : t + ' خانات'; }

    function show(list) {
        var style = document.createElement('style');
        style.textContent = CSS;
        document.head.appendChild(style);
        var still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
        var bg = document.createElement('div');
        bg.className = 'agp-pn-bg';
        bg.innerHTML =
            '<div class="agp-pn" role="dialog" aria-modal="true" aria-labelledby="agp-pn-t" aria-describedby="agp-pn-d">' +
              '<div class="agp-pn-txt">' +
                '<h2 id="agp-pn-t">آيديك صار بالحروف</h2>' +
                '<p class="agp-pn-msg" id="agp-pn-d">اختره عربي أو إنجليزي أو أرقام، أو اخلط الحروف مع الأرقام. تقدر تمتلك أكثر من آيدي، وتهدي اللي تبي.</p>' +
                '<ul class="agp-pn-list">' + list.map(function (p) {
                    return '<li><span class="agp-pn-ex" aria-hidden="true">' + P.badge(EXAMPLE[p.pidTier]).outerHTML + '</span><span class="agp-pn-ty">' + P.info(p.pidTier).name + ' <small>' + digits(p.pidTier) + '</small></span>' +
                        '<span class="agp-pn-pr">' + Number(p.price).toFixed(2) + ' <small>ر.س</small></span></li>';
                }).join('') + '</ul>' +
                '<a class="btn btn-lg btn-primary agp-pn-go" href="' + STORE_URL + '">اختر آيديك</a>' +
                '<p class="agp-pn-note">تختاره قبل الدفع، ويصير آيدي حسابك على طول بدون كود.</p>' +
              '</div>' +
              '<div class="agp-pn-st" aria-hidden="true">' + KINDS.map(function (k) {
                  return '<div class="agp-pn-k ' + k.cls + '"><div class="agp-pn-b">' + P.badge(k.ids[0], { label: true }).outerHTML + '</div><span>' + k.name + '</span></div>';
              }).join('') + '</div>' +
              '<button type="button" class="btn btn-icon agp-pn-x" aria-label="إغلاق"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>' +
            '</div>';
        var lastFocus = document.activeElement, prevOverflow = document.body.style.overflow;
        // كل مرة نوع واحد يتبدّل، بالدور
        var boxes = bg.querySelectorAll('.agp-pn-b'), n = 0;
        var timer = still ? 0 : setInterval(function () {
            var i = n % KINDS.length, id = KINDS[i].ids[(Math.floor(n / KINDS.length) + 1) % KINDS[i].ids.length], b = boxes[i];
            n++;
            b.classList.add('is-sw');
            setTimeout(function () { b.replaceChildren(P.badge(id, { label: true })); b.classList.remove('is-sw'); }, 230);
        }, SWAP_MS / 2);
        function close() {
            clearInterval(timer);
            document.removeEventListener('keydown', onKey, true);
            document.body.style.overflow = prevOverflow;
            bg.classList.add('is-out');
            setTimeout(function () { bg.remove(); style.remove(); }, 220);
            if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
        }
        function onKey(e) {
            if (e.key === 'Escape') { e.preventDefault(); close(); return; }
            if (e.key !== 'Tab') return;
            e.preventDefault();
            var go = bg.querySelector('.agp-pn-go');
            (document.activeElement === go ? bg.querySelector('.agp-pn-x') : go).focus();
        }
        bg.addEventListener('click', function (e) { if (e.target === bg) close(); });
        bg.querySelector('.agp-pn-x').addEventListener('click', close);
        document.addEventListener('keydown', onKey, true);
        document.body.style.overflow = 'hidden';
        document.body.appendChild(bg);
        if (!preview) saveSeen();   // تنحسب من أول ما تطلع، حتى لو سكّر الصفحة
        bg.querySelector('.agp-pn-go').focus({ preventScroll: true });
    }

    function modalOpen() {
        return Array.prototype.some.call(document.querySelectorAll('[aria-modal="true"]'), function (d) {
            return !d.hidden && d.getClientRects().length > 0 && getComputedStyle(d).visibility !== 'hidden';
        });
    }

    var turn = decide();
    window.AGPPromoTurn = turn.then(function (list) { return Boolean(list || window.AGPNewGameTurn); });
    turn.then(function (list) {
        if (!list) return;
        setTimeout(function wait() {
            if (modalOpen()) { setTimeout(wait, 500); return; }
            show(list);
        }, 1200);
    });
}());
