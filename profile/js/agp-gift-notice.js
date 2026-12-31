/**
 * نافذة «وصلتك هدية»: لما أحد يشتري منتج من المتجر ويهديه لهذا الحساب (زر «إهداء» —
 * js/agp-direct-pay.js). تطلع مرة وحدة لكل هدية، والمنتج يكون انضاف للحساب من قبل.
 *
 * وتطلع بعد لما أحد يهديه آيدي مميز من آيدياته (ownedId — backend/premium-id/id-wallet-service.js).
 *
 * GET /api/store/gifts ← الهدايا اللي ما شافها، POST /api/store/gifts/seen بعد ما يقفلها.
 * تنتظر لين تنقفل أي نافذة ثانية. يعتمد على auth/auth-client.js وcss/agp-site.css.
 */
(function () {
    'use strict';
    var A = window.AGPAuth;
    if (!A || !A.request) return;

    var CSS = '.agp-gn{position:fixed;inset:0;z-index:9000;display:grid;place-items:center;padding:16px;direction:rtl;background:rgba(8,6,18,.78)}' +
        '.agp-gn-box{width:min(420px,100%);max-height:100%;overflow:auto;padding:28px 24px 24px;border-radius:26px;text-align:center;color:#fff;background:#3a0c28;border:1px solid rgba(255,150,195,.4);box-shadow:0 40px 90px -30px #000}' +
        '.agp-gn-box>svg{width:64px;height:64px;color:#ff8fbd}' +
        '.agp-gn-box h2{margin:10px 0 0;font:700 1.6rem/1.4 var(--f-display);color:#fff}' +
        '.agp-gn-from{display:block;margin-top:2px;font-size:2rem;color:#ffb3d1;overflow-wrap:anywhere}' +
        '.agp-gn-box ul{display:grid;gap:8px;margin:16px 0 0;padding:0;list-style:none}' +
        '.agp-gn-box li{padding:12px 14px;border-radius:14px;background:rgba(255,255,255,.07);overflow-wrap:anywhere}' +
        '.agp-gn-box li b{display:block;font:700 1.1rem/1.5 var(--f-ui)}' +
        '.agp-gn-box li span{color:#ffd0e2}' +
        '.agp-gn-box p{margin:14px 0 0;line-height:1.7;color:#ffd0e2}' +
        '.agp-gn-acts{display:flex;flex-wrap:wrap;gap:10px;margin-top:20px}.agp-gn-acts .btn{flex:1 1 140px;justify-content:center}';
    var ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7"/><path d="M7.5 8a2.5 2.5 0 0 1 0-5C11 3 12 8 12 8s1-5 4.5-5a2.5 2.5 0 0 1 0 5"/></svg>';

    function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }

    function show(gifts) {
        var style = el('style'); style.textContent = CSS; document.head.appendChild(style);
        var bg = el('div', 'agp-gn'), box = el('div', 'agp-gn-box'), ul = el('ul'), acts = el('div', 'agp-gn-acts');
        box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-labelledby', 'agp-gn-t');
        box.innerHTML = ICON;
        // اسم المهدي بارز بالعنوان لو كلها من شخص واحد، وإلا تحت كل هدية
        var from = gifts.every(function (g) { return g.from && g.from === gifts[0].from; }) ? gifts[0].from : null;
        var h = el('h2', '', (gifts.length > 1 ? 'وصلتك هدايا' : 'وصلتك هدية') + (from ? ' من' : '')); h.id = 'agp-gn-t';
        if (from) h.append(el('bdi', 'agp-gn-from', from));
        gifts.forEach(function (g) {
            var li = el('li');
            // عزل الاتجاه عشان ما ينقلب #777
            li.append(el('b', '', g.items.join('، ').replace(/#[^\s،]+/g, '\u2068$&\u2069')));
            if (!from) { var w = el('span', '', g.from ? 'من ' : 'من أحد مستخدمي الموقع'); if (g.from) w.append(el('bdi', '', g.from)); li.append(w); }
            ul.append(li);
        });
        var pid = gifts.some(function (g) { return g.premiumId; });
        var sub = !pid && gifts.some(function (g) { return g.subscription; });
        var own = gifts.every(function (g) { return g.ownedId; });
        var go = el('a', 'btn btn-primary', pid ? 'اختر آيديك' : own ? 'شوف آيدياتك' : sub ? 'شوف اشتراكك' : 'شوفها بملفك'), x = el('button', 'btn btn-ghost', 'إغلاق');
        go.href = pid ? 'redeem.html' : own ? 'profile.html#premium-ids' : sub ? 'profile.html#subscription' : 'profile.html'; x.type = 'button';
        acts.append(go, x);
        box.append(h, ul, el('p', '', pid ? 'انضافت لحسابك، وباقي تختار آيديك، أرقام أو حروف.' : own ? 'انضاف لآيدياتك المميزة، وتقدر تفعّله متى ما تبي.' : sub ? 'اشتراكك تفعّل بحسابك، بدون كود.' : 'انضافت لحسابك، وتقدر تفعّلها من ملفك.'), acts);
        bg.append(box);

        var last = document.activeElement;
        function seen() { return A.request('/api/store/gifts/seen', { method: 'POST', body: { ids: gifts.map(function (g) { return g.id; }) } }).catch(function () {}); }
        function close() {
            document.removeEventListener('keydown', key, true);
            bg.remove(); style.remove(); seen();
            if (last && last.focus) last.focus({ preventScroll: true });
        }
        function key(e) {
            if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); close(); return; }
            if (e.key !== 'Tab') return;
            e.preventDefault();
            (document.activeElement === go ? x : go).focus();
        }
        x.addEventListener('click', close);
        bg.addEventListener('click', function (e) { if (e.target === bg) close(); });
        // ينتظر التسجيل قبل ما ينتقل، وإلا الطلب ينقطع وتطلع النافذة مرة ثانية
        go.addEventListener('click', function (e) { e.preventDefault(); var to = function () { location.href = go.href; }; seen().then(to, to); });
        document.addEventListener('keydown', key, true);
        document.body.append(bg);
        go.focus({ preventScroll: true });
    }

    function modalOpen() {
        return Array.prototype.some.call(document.querySelectorAll('[aria-modal="true"]'), function (d) {
            return !d.hidden && d.getClientRects().length > 0 && getComputedStyle(d).visibility !== 'hidden';
        });
    }
    function start() {
        if (!A.getToken || !A.getToken()) return;
        A.request('/api/store/gifts').then(function (r) {
            if (!r || !r.success || !r.gifts.length) return;
            (function wait() { if (modalOpen()) setTimeout(wait, 600); else show(r.gifts); }());
        }).catch(function () {});
    }
    setTimeout(start, 800);
}());
