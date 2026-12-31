/**
 * نافذة إعلان يومية بالرئيسية (index.html) ومكتبة الألعاب (games.html): «الدفع صار أسهل ومن داخل الموقع».
 *
 *  - مرة باليوم لكل مستخدم (اليوم بتوقيت السعودية). مسجّل الدخول ينحفظ بحسابه بالسيرفر
 *    (GET /api/notices/seen?key=..&daily=1 وPOST — backend/notices/seen-notices.js) فما تتكرر له بجهاز ثاني
 *    بنفس اليوم، والزائر بالمتصفح (localStorage 'agp:notice:<KEY>' = تاريخ آخر يوم شافها).
 *  - تنتظر لين تنقفل أي نافذة ثانية (دخول، أسئلة شائعة...).
 *  - الباركود (assets/notices/applepay-qr.svg) للتوضيح، ولو أحد مسحه يفتح المتجر. باركود Apple Pay الحقيقي يطلع بصفحة الدفع.
 *  إعلان ثاني = غيّر NOTICE_KEY والنص بـshow(). إيقافه = احذف سطر السكربت من index.html وgames.html.
 *
 * للمعاينة بدون ما ينحفظ: index.html?notice=daily-preview
 */
(function () {
    'use strict';

    var NOTICE_KEY = 'direct-pay-daily-2026-12';
    var LOCAL_KEY = 'agp:notice:' + NOTICE_KEY;
    var STORE_URL = 'frames.html';
    // الدخوليات المعروضة بالمتجر — الصورة assets/entrances/<key>/poster.webp
    var ENTRANCES = [['royal', 'ملكي'], ['stars', 'النجوم'], ['nitro', 'نيترو'], ['princess', 'الأميرة'], ['storm', 'العاصفة']];
    var A = window.AGPAuth;
    var preview = /[?&]notice=daily-preview\b/.test(location.search);

    function today() { return new Date(Date.now() + 3 * 3600 * 1000).toISOString().slice(0, 10); }
    function loggedIn() { return Boolean(A && A.getToken && A.getToken()); }
    // التخزين مقفول = نعتبره شافها (وإلا تطلع مع كل صفحة)
    function seenLocally() { try { return localStorage.getItem(LOCAL_KEY) === today(); } catch (e) { return true; } }
    function saveLocal() { try { localStorage.setItem(LOCAL_KEY, today()); } catch (e) {} }
    function saveServer() { if (loggedIn() && A.request) A.request('/api/notices/seen', { method: 'POST', body: { key: NOTICE_KEY } }).catch(function () {}); }

    // شعارات الدفع مرسومة هنا (بدون صور خارجية)
    var APPLE_PAY = 'M6.86 8.53c-.3.016-.668.199-.88.456-.191.22-.36.58-.316.918.338.03.675-.169.888-.418.205-.258.345-.603.308-.955zM9.067 8.95v5.493h.852v-1.877h1.18c1.078 0 1.835-.739 1.835-1.812 0-1.07-.742-1.805-1.808-1.805zM9.919 9.669h.982c.739 0 1.161.396 1.161 1.089 0 .692-.422 1.092-1.164 1.092h-.979zM6.765 9.969c-.45.01-.83.28-1.05.28-.235 0-.593-.264-.981-.257a1.446 1.446 0 0 0-1.23.747c-.527.908-.139 2.255.374 2.995.249.366.549.769.944.754.373-.014.52-.242.973-.242.454 0 .586.242.98.235.41-.007.667-.366.915-.733.286-.417.403-.82.41-.841-.007-.008-.79-.308-.797-1.209-.008-.754.615-1.113.644-1.135-.352-.52-.9-.578-1.09-.593a1.123 1.123 0 0 0-.092-.002zM14.969 10.366c-.99 0-1.606.533-1.652 1.256h.777c.072-.358.369-.586.845-.586.502 0 .803.266.803.711v.309l-1.097.064c-.951.054-1.488.484-1.488 1.184 0 .72.548 1.207 1.332 1.207.526 0 1.032-.281 1.264-.727h.019v.659h.788v-2.76c0-.803-.62-1.317-1.591-1.317zM16.909 10.438l1.446 4.009c0 .003-.073.24-.073.247-.125.41-.33.571-.711.571-.069 0-.206 0-.267-.015v.666c.06.011.267.019.335.019.83 0 1.226-.312 1.568-1.283l1.5-4.214h-.868l-1.012 3.259h-.015l-1.013-3.26zM15.742 12.627v.316c0 .521-.45.917-1.024.917-.442 0-.731-.228-.731-.579 0-.342.278-.56.769-.593z';
    var LOGO = {
        visa: '<svg viewBox="0 8.1 24 7.8" fill="#1a1f71" aria-hidden="true"><path d="M9.112 8.262L5.97 15.758H3.92L2.374 9.775c-.094-.368-.175-.503-.461-.658C1.447 8.864.677 8.627 0 8.479l.046-.217h3.3a.904.904 0 01.894.764l.817 4.338 2.018-5.102zm8.033 5.049c.008-1.979-2.736-2.088-2.717-2.972.006-.269.262-.555.822-.628a3.66 3.66 0 011.913.336l.34-1.59a5.207 5.207 0 00-1.814-.333c-1.917 0-3.266 1.02-3.278 2.479-.012 1.079.963 1.68 1.698 2.04.756.367 1.01.603 1.006.931-.005.504-.602.725-1.16.734-.975.015-1.54-.263-1.992-.473l-.351 1.642c.453.208 1.289.39 2.156.398 2.037 0 3.37-1.006 3.377-2.564m5.061 2.447H24l-1.565-7.496h-1.656a.883.883 0 00-.826.55l-2.909 6.946h2.036l.405-1.12h2.488zm-2.163-2.656l1.02-2.815.588 2.815zm-8.16-4.84l-1.603 7.496H8.34l1.605-7.496z"/></svg>',
        apple: '<svg viewBox="3.25 8.53 17.45 7.40" fill="currentColor" aria-hidden="true"><path d="' + APPLE_PAY + '"/></svg>',
        mada: '<svg viewBox="0 0 74 30" aria-hidden="true"><rect x="0" y="3" width="26" height="10.5" rx="1.5" fill="#84b740"/><rect x="0" y="16.5" width="26" height="10.5" rx="1.5" fill="#259bd6"/>' +
            '<text x="53" y="12.5" text-anchor="middle" font-family="Tajawal,Arial,sans-serif" font-size="16" font-weight="700" fill="#2b2b33">مدى</text>' +
            '<text x="53" y="27" text-anchor="middle" font-family="Arial,sans-serif" font-size="15" font-weight="700" fill="#2b2b33">mada</text></svg>'
    };

    // نافذة فاتحة بألوان متنوعة: أبيض للنص، سماوي لرسمة الدفع، أصفر لشريط الدخوليات.
    // الخطوط والزر من css/agp-site.css. الارتفاع يتقسم على --z (تكبير الصفحة بالشاشات الكبيرة)
    var CSS = '' +
        '.agp-dn-bg{position:fixed;inset:0;z-index:9000;display:flex;align-items:center;justify-content:center;padding:16px;direction:rtl;' +
            'background:rgba(8,6,18,.72);backdrop-filter:blur(var(--blur));-webkit-backdrop-filter:blur(var(--blur));animation:agpDnFade .25s ease both;transition:opacity .2s}' +
        '.agp-dn-bg.is-out{opacity:0}' +
        '.agp-dn{position:relative;display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.08fr);grid-template-areas:"head scene" "pay scene" "foot scene" "ent ent";grid-template-rows:auto 1fr auto auto;' +
            'width:min(900px,100%);max-height:calc((100vh - 32px)/var(--z,1));max-height:calc((100dvh - 32px)/var(--z,1));overflow-y:auto;border-radius:26px;' +
            'background:#fff;color:#1f1838;color-scheme:light;box-shadow:0 40px 90px -30px #000;text-align:right;animation:agpDnIn .4s var(--ease) both}' +
        '.agp-dn-head{grid-area:head;padding:36px 32px 0}' +
        '.agp-dn h2{font:700 1.9rem/1.45 var(--f-display);color:#1f1838}' +
        '.agp-dn h2 em{font-style:normal;color:#0a7f6b}' +
        '.agp-dn-msg{margin-top:10px;font-size:1.1rem;line-height:1.75;color:#565070;text-wrap:pretty}' +
        '.agp-dn-pay{grid-area:pay;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));align-content:center;gap:10px;margin:0;padding:22px 32px;list-style:none}' +
        '.agp-dn-pay li{display:grid;place-items:center;height:64px;border-radius:16px}' +
        '.agp-dn-pay svg{display:block;height:auto}' +
        '.agp-dn-pay .v{background:#e4e9ff}.agp-dn-pay .v svg{width:62px}' +
        '.agp-dn-pay .a{background:#000;color:#fff}.agp-dn-pay .a svg{width:62px}' +
        '.agp-dn-pay .m{background:#e6f7d9}.agp-dn-pay .m svg{width:74px}' +
        '.agp-dn-foot{grid-area:foot;padding:0 32px 30px}' +
        '.agp-dn-foot .btn{display:flex}' +
        // رسمة: لابتوب فيه باركود Apple Pay، وآيفون يمسحه ويأكد
        '.agp-dn-scene{grid-area:scene;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:34px 26px 26px;background:#cdeaff}' +
        '.agp-dn-art{position:relative;width:min(350px,100%);direction:ltr}' +
        '.agp-dn-lap{position:relative;margin:0 9%;padding:9px 9px 11px;border-radius:15px 15px 0 0;background:#2b2742}' +
        '.agp-dn-scr{display:grid;place-items:center;aspect-ratio:16/10.4;border-radius:7px;background:#fff}' +
        '.agp-dn-qr{position:relative;height:88%;aspect-ratio:1;overflow:hidden}' +
        '.agp-dn-qr img{display:block;width:100%;height:100%}' +
        '.agp-dn-qr::after{content:"";position:absolute;left:0;right:0;top:0;height:3px;border-radius:3px;background:#ff5d73;box-shadow:0 0 12px 2px rgba(255,93,115,.6);opacity:0;animation:agpDnScan 1.5s ease-in-out .7s 2 both}' +
        '.agp-dn-base{height:13px;border-radius:3px 3px 14px 14px;background:#4a4468}' +
        '.agp-dn-ph{position:absolute;right:0;bottom:-10px;width:25%;aspect-ratio:9/17.6;padding:4px;border-radius:17px;background:#ff8f6b;box-shadow:-8px 10px 22px -10px rgba(20,40,80,.55)}' +
        '.agp-dn-ph div{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:9px;height:100%;border-radius:13px;background:#fff;color:#000}' +
        '.agp-dn-ph div svg:first-child{width:58%}' +
        '.agp-dn-ok{width:46%;animation:agpDnPop .45s cubic-bezier(.2,1.5,.4,1) 3.7s both}' +
        '.agp-dn-cap{margin-top:26px;text-align:center}' +
        '.agp-dn-cap b{display:block;font:700 1.18rem/1.5 var(--f-ui);color:#12304a}' +
        '.agp-dn-cap span{display:block;margin-top:2px;font-size:.98rem;line-height:1.6;color:#335672;text-wrap:balance}' +
        // الدخوليات: شريط صغير
        '.agp-dn-ent{grid-area:ent;display:flex;align-items:center;justify-content:space-between;gap:16px;padding:12px 32px;background:#ffe7a3;color:#4a3300}' +
        '.agp-dn-ent b{font:700 1.02rem/1.5 var(--f-ui)}' +
        '.agp-dn-ent span{display:flex;gap:7px}' +
        '.agp-dn-ent img{display:block;width:74px;aspect-ratio:16/9;object-fit:cover;border-radius:8px}' +
        '.agp-dn .agp-dn-x{position:absolute;top:12px;left:12px;z-index:2;border-radius:50%;background:#fff;color:#1f1838}' +
        '.agp-dn .agp-dn-x:hover{background:#eef0f7}' +
        '.agp-dn :focus-visible{outline-color:#5a2fc0}' +
        '@keyframes agpDnFade{from{opacity:0}}' +
        '@keyframes agpDnIn{from{opacity:0;transform:translateY(16px)}}' +
        '@keyframes agpDnScan{0%{top:2%;opacity:0}12%,88%{opacity:1}100%{top:97%;opacity:0}}' +
        '@keyframes agpDnPop{from{opacity:0;transform:scale(.3)}}' +
        // الجوال: عمود واحد، والزر ثابت تحت
        '@media (max-width:820px) and (min-height:481px),(max-width:599px){.agp-dn{grid-template-columns:minmax(0,1fr);grid-template-rows:none;grid-template-areas:"head" "pay" "scene" "ent" "foot";width:min(480px,100%)}' +
            '.agp-dn-head{padding:22px 20px 0}.agp-dn h2{padding-left:44px;font-size:1.42rem}.agp-dn-msg{margin-top:6px;font-size:1.02rem;line-height:1.65}' +
            '.agp-dn .agp-dn-x{background:#f0eff6}.agp-dn-pay{padding:14px 20px;gap:8px}.agp-dn-pay li{height:52px;border-radius:14px}.agp-dn-pay .v svg,.agp-dn-pay .a svg{width:54px}.agp-dn-pay .m svg{width:64px}' +
            '.agp-dn-scene{padding:20px 16px 16px}.agp-dn-art{width:min(260px,100%)}.agp-dn-cap{margin-top:20px}.agp-dn-cap b{font-size:1.06rem}.agp-dn-cap span{font-size:.92rem}' +
            '.agp-dn-ent{padding:9px 20px;gap:10px}.agp-dn-ent b{font-size:.92rem;line-height:1.4}.agp-dn-ent span{gap:4px}.agp-dn-ent img{width:36px;aspect-ratio:1;border-radius:7px}' +
            '.agp-dn-foot{position:sticky;bottom:0;padding:12px 20px 16px;background:#fff}}' +
        // الجوال بالعرض: كل شي مضغوط عشان زر المتجر يبان بدون سحب
        '@media (min-width:600px) and (max-height:480px){.agp-dn{width:min(760px,100%)}.agp-dn-head{padding:14px 20px 0}.agp-dn h2{font-size:1.2rem}.agp-dn-msg{margin-top:2px;font-size:.92rem;line-height:1.5}' +
            '.agp-dn-pay{padding:8px 20px}.agp-dn-pay li{height:42px;border-radius:12px}.agp-dn-pay svg{max-width:50px}.agp-dn-foot{padding:0 20px 12px}.agp-dn-foot .btn{--h:42px}' +
            '.agp-dn-scene{padding:14px 14px 10px}.agp-dn-art{width:200px}.agp-dn-cap{margin-top:16px}.agp-dn-cap b{font-size:.95rem}.agp-dn-cap span{display:none}' +
            '.agp-dn-ent{padding:6px 20px}.agp-dn-ent b{font-size:.92rem}.agp-dn-ent img{width:48px}}' +
        '@media (prefers-reduced-motion:reduce){.agp-dn,.agp-dn-bg,.agp-dn-ok,.agp-dn-qr::after{animation:none}}';

    function show() {
        var style = document.createElement('style');
        style.textContent = CSS;
        document.head.appendChild(style);
        var bg = document.createElement('div');
        bg.className = 'agp-dn-bg';
        bg.innerHTML =
            '<div class="agp-dn" role="dialog" aria-modal="true" aria-labelledby="agp-dn-t" aria-describedby="agp-dn-d">' +
              '<div class="agp-dn-head">' +
                '<h2 id="agp-dn-t">الدفع صار أسهل <em>ومن داخل الموقع</em></h2>' +
                '<p class="agp-dn-msg" id="agp-dn-d">أي شي تشتريه يوصلك تلقائي، بدون الطريقة السابقة بالأكواد.</p>' +
              '</div>' +
              '<ul class="agp-dn-pay" aria-label="طرق الدفع">' +
                '<li class="a">' + LOGO.apple + '<span class="sr">Apple Pay</span></li>' +
                '<li class="m">' + LOGO.mada + '<span class="sr">مدى</span></li>' +
                '<li class="v">' + LOGO.visa + '<span class="sr">فيزا</span></li>' +
              '</ul>' +
              '<div class="agp-dn-scene">' +
                '<div class="agp-dn-art" aria-hidden="true">' +
                  '<div class="agp-dn-lap"><div class="agp-dn-scr"><div class="agp-dn-qr"><img src="assets/notices/applepay-qr.svg" alt=""></div></div></div>' +
                  '<div class="agp-dn-base"></div>' +
                  '<div class="agp-dn-ph"><div>' + LOGO.apple +
                    '<svg class="agp-dn-ok" viewBox="0 0 24 24"><circle cx="12" cy="12" r="12" fill="#12b886"/><path d="M6.8 12.4l3.5 3.5 7-7.4" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>' +
                  '</div></div>' +
                '</div>' +
                '<p class="agp-dn-cap"><b>ادفع بـApple Pay حتى من الكمبيوتر</b><span>اختره وقت الدفع، وامسح الباركود بكاميرا الآيفون.</span></p>' +
              '</div>' +
              '<div class="agp-dn-foot"><a class="btn btn-lg btn-primary agp-dn-go" href="' + STORE_URL + '">افتح المتجر</a></div>' +
              '<a class="agp-dn-ent" href="' + STORE_URL + '"><b>الدخوليات صارت متوفرة</b><span>' +
                ENTRANCES.map(function (e) { return '<img src="assets/entrances/' + e[0] + '/poster.webp" alt="' + e[1] + '" title="' + e[1] + '">'; }).join('') +
              '</span></a>' +
              '<button type="button" class="btn btn-icon agp-dn-x" aria-label="إغلاق"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>' +
            '</div>';
        var lastFocus = document.activeElement, prevOverflow = document.body.style.overflow;
        function close() {
            document.removeEventListener('keydown', onKey, true);
            document.body.style.overflow = prevOverflow;
            bg.classList.add('is-out');
            setTimeout(function () { bg.remove(); style.remove(); }, 220);
            if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
        }
        function onKey(e) {
            if (e.key === 'Escape') { e.preventDefault(); close(); return; }
            if (e.key !== 'Tab') return;
            var f = bg.querySelectorAll('a,button'), first = f[0], last = f[f.length - 1], cur = document.activeElement;
            if (!bg.contains(cur) || (!e.shiftKey && cur === last)) { e.preventDefault(); first.focus(); }
            else if (e.shiftKey && cur === first) { e.preventDefault(); last.focus(); }
        }
        bg.addEventListener('click', function (e) { if (e.target === bg) close(); });
        bg.querySelector('.agp-dn-x').addEventListener('click', close);
        document.addEventListener('keydown', onKey, true);
        document.body.style.overflow = 'hidden';
        document.body.appendChild(bg);
        if (!preview) { saveLocal(); saveServer(); }   // تنحسب من أول ما تطلع، حتى لو سكّر الصفحة
        bg.querySelector('.agp-dn-go').focus({ preventScroll: true });
    }

    function modalOpen() {
        return Array.prototype.some.call(document.querySelectorAll('[aria-modal="true"]'), function (d) {
            return !d.hidden && d.getClientRects().length > 0 && getComputedStyle(d).visibility !== 'hidden';
        });
    }
    function whenFree() {
        if (!preview && seenLocally()) return;   // ممكن طلعت بتبويب ثاني وقت الانتظار
        if (modalOpen()) { setTimeout(whenFree, 500); return; }
        show();
    }

    function start() {
        if (preview) { whenFree(); return; }
        if (seenLocally()) return;
        if (!loggedIn() || !A.request) { whenFree(); return; }
        A.request('/api/notices/seen?daily=1&key=' + encodeURIComponent(NOTICE_KEY)).then(function (r) {
            if (!r || !r.success) return;
            if (r.seen) saveLocal(); else whenFree();
        }).catch(function () {});
    }

    // إعلان ثاني بيطلع بهالصفحة (js/agp-premium-id-notice.js): هذا يأجل نفسه للصفحة الجاية
    function myTurn() { Promise.resolve(preview ? false : window.AGPPromoTurn).then(function (other) { if (!other) start(); }); }
    function delayed() { setTimeout(myTurn, 1500); }
    if (document.readyState !== 'loading') delayed(); else document.addEventListener('DOMContentLoaded', delayed);
}());
