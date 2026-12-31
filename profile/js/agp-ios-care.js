/**
 * عناية الآيفون والآيباد (AGP iOS Care) — يُحمَّل أول شي بـ<head> كل صفحات الموقع والألعاب
 * (قبل أي سكربت ثاني، عشان يلحق يغلّف الصوت قبل ما تنشئه اللعبة).
 *
 * يحل مشاكل Safari على الآيفون/الآيباد تلقائياً بدون أي تعديل بالألعاب:
 *
 * 1) الصوت (iOS بس):
 *    - محرك صوت الويب (AudioContext) يوقف لما Safari يروح للخلفية أو تجي مكالمة أو
 *      يفتح الستريمر تطبيق ثاني، وما يرجع لحاله ← نرجّعه تلقائياً (لما ترجع الصفحة،
 *      مع أي لمسة، وفحص كل 3 ثواني). اللعبة اللي توقف الصوت بنفسها (suspend) نحترمها.
 *    - أغاني الجوال (سبوتيفاي، أنغامي...) كانت تنقفل لما تفتح لعبة ← نخلي جلسة الصوت «ambient»:
 *      صوت اللعبة يطلع فوق الأغنية بدون ما يوقفها. المقابل: الجوال على الصامت يكتم صوت اللعبة.
 *      لا ترجّعها «playback»: iOS يوقف معها أي صوت ثاني بالجوال، وما فيه نوع يجمع الاثنين.
 *    - iOS يرفض تشغيل <audio> جديد من غير لمسة (أصوات الإقصاء والبطاقات تشتغل من تعليقات
 *      البث، مو من لمسة) ← لو رفض، نشغّل نفس الملف عبر AudioContext المفتوح بأول لمسة.
 *    - فيديو الفوز (فيديو متكرر بصوت بصفحات الألعاب) يرفضه iOS بصوت من غير لمسة ← نشغّله مكتوم ومعه
 *      صوته من AudioContext، ولو ما طلع الصوت يظهر فوقه زر «اضغط للصوت».
 *    - iOS يسمح بعدد محدود من AudioContext بالصفحة؛ اللعبة اللي تنشئ وحدة لكل صوت يختفي
 *      صوتها بعد شوي ← بعد الحد نعطيها الموجودة بدل جديدة.
 *
 * 2) خفة الرسم (iOS بس): ضبابية الخلفية (backdrop-filter) والتوهجات المضببة الكبيرة يرسمها
 *    Safari بطبقات ضخمة تاكل الذاكرة، والصفحة تنقفل («A problem repeatedly occurred»)
 *    وتعيد تحميل نفسها واللعبة ترجع من أول ← نشيل ضبابية الخلفية، والتوهجات الكبيرة
 *    تصير ناعمة بقناع خفيف بدل الضبابية. الشكل يبقى تقريباً نفسه.
 *
 * 3) آخر نسخة من الموقع (جوال/آيباد بس): الصفحة المفتوحة أيام بسفاري تبقى على كود قديم.
 *    نفحص agp-version.txt (تاريخ آخر نشر من Render) لما ترجع الصفحة وكل 15 دقيقة:
 *    - صفحات الموقع العادية: لو فيه نسخة أجدد تتحدث لحالها (لما ترجع للصفحة، أو بعد دقيقة بدون لمس).
 *      ولو بقت مخفية 6 ساعات تتحدث وقت الرجوع لتفريغ الذاكرة.
 *    - ما تتحدث أبداً وفيها شغل للمستخدم (دالة busy): لمس شي بالصفحة بآخر 6 ساعات، ملف مختار، خانة
 *      مكتوب فيها، نافذة مفتوحة (دفع، تعديل...)، أو فيديو/صوت شغال. التمرير لحاله ما ينحسب لمس.
 *    - صفحات الألعاب والبث والاستوديو: تتحدث بس لو كانت مخفية 12 ساعة، يعني ما فيه مباراة شغالة.
 *
 * الإيقاف للتجربة: ?ioscare=0 بالرابط، أو localStorage 'agp:ios-care' = 'off'.
 * ملف مستقل بدون اعتماد على AGP (يُحمَّل قبل agp-core.js)، وما يضيف أي متغير عام.
 */
(function () {
    'use strict';

    var W = window, D = document, N = navigator;
    try {
        if (/[?&]ioscare=0\b/.test(location.search) || W.localStorage.getItem('agp:ios-care') === 'off') return;
    } catch (e) { /* التخزين مقفول: نكمل عادي */ }

    var IOS = /iP(hone|ad|od)/.test(N.userAgent) || (N.platform === 'MacIntel' && N.maxTouchPoints > 1);
    // الكمبيوتر (حتى لو شاشته لمس) وOBS وبرامج البث: ما نسوي أي شي
    if (W.obsstudio || /\bOBS\//.test(N.userAgent) || !(IOS || /Android/.test(N.userAgent))) return;

    var SCRIPT = D.currentScript;
    var ROOT = (SCRIPT && SCRIPT.src) ? SCRIPT.src.replace(/js\/agp-ios-care\.js(\?.*)?$/, '') : (location.origin + '/');
    function noop() {}
    function visible() { return D.visibilityState !== 'hidden'; }

    /* ───────────────────────── 1) الصوت ───────────────────────── */
    if (IOS) (function audio() {
        var Native = W.AudioContext || W.webkitAudioContext;
        var ctxs = [];          // كل AudioContext حي بالصفحة
        var MAX_CTX = 4;        // iOS يبدأ يرفض/يكتم بعد عدد قليل
        var shared = null;      // سياقنا لتشغيل <audio> المرفوض

        // مرة وحدة قبل أي صوت، عشان ما تنقفل أغاني الجوال. الصفحة اللي تختار نوع ثاني بنفسها ما نغيّر عليها
        try { if (N.audioSession) N.audioSession.type = 'ambient'; } catch (e) {}
        // المايك ما يشتغل بـSafari وجلسة الصوت «ambient» ← نرجّعها تلقائية أول ما تطلبه الصفحة
        try {
            var MD = N.mediaDevices, nGum = MD && MD.getUserMedia;
            if (nGum) MD.getUserMedia = function (c) {
                if (c && c.audio) { try { if (N.audioSession) N.audioSession.type = 'auto'; } catch (e) {} }
                return nGum.apply(MD, arguments);
            };
        } catch (e) {}
        function alive(c) { return c && c.state !== 'closed'; }
        function prune() { ctxs = ctxs.filter(alive); }

        function track(c) {
            ctxs.push(c);
            var nSuspend = c.suspend, nResume = c.resume, nClose = c.close;
            c.__agpRefs = 1;
            c.close = function () { if (--c.__agpRefs > 0) return Promise.resolve(); return nClose.apply(c, arguments); };
            // اللعبة توقف الصوت بنفسها (كتم) ← ما نرجّعه غصب عنها
            c.suspend = function () { c.__agpHeld = true; return nSuspend.apply(c, arguments); };
            c.resume = function () { c.__agpHeld = false; return nResume.apply(c, arguments); };
            try {
                c.addEventListener('statechange', function () {
                    if (c.state !== 'running' && c.state !== 'closed' && !c.__agpHeld && visible()) setTimeout(kick, 300);
                });
            } catch (e) {}
            return c;
        }

        if (Native) {
            var Patched = function (opts) {
                prune();
                if (ctxs.length >= MAX_CTX) {
                    // فوق الحد: نرجّع آخر سياق حي (يتقفل فعلياً بس لما يقفله كل اللي أخذوه)
                    // وما نعطيها سياقنا (shared): لو كتمته اللعبة ينكتم معه صوت البطاقات
                    var own = ctxs.filter(function (x) { return x !== shared; });
                    var reuse = own[own.length - 1];
                    reuse.__agpRefs++;
                    return reuse;
                }
                var c = opts !== undefined ? new Native(opts) : new Native();
                return track(c);
            };
            Patched.prototype = Native.prototype;
            try { W.AudioContext = Patched; } catch (e) {}
            try { W.webkitAudioContext = Patched; } catch (e) {}
        }

        function kick() {
            prune();
            for (var i = 0; i < ctxs.length; i++) {
                var c = ctxs[i];
                if (c.state !== 'running' && !c.__agpHeld) {
                    try { var p = Native.prototype.resume.call(c); if (p && p.catch) p.catch(noop); } catch (e) {}
                }
            }
        }

        // أول لمسة: نفتح سياقنا ونشغّل صمت قصير (iOS يفتح الصوت بس داخل لمسة)
        function unlock() {
            if (!Native) return;
            try {
                if (!shared || shared.state === 'closed') shared = track(new Native());
                if (shared.state !== 'running') Native.prototype.resume.call(shared).catch(noop);
                var b = shared.createBuffer(1, 1, 22050), s = shared.createBufferSource();
                s.buffer = b; s.connect(shared.destination); s.start(0);
            } catch (e) {}
        }

        function onGesture() { unlock(); kick(); }
        ['pointerdown', 'touchend', 'click', 'keydown'].forEach(function (t) {
            D.addEventListener(t, onGesture, { capture: true, passive: true });
        });
        D.addEventListener('visibilitychange', function () { if (visible()) setTimeout(kick, 150); });
        W.addEventListener('pageshow', function () { setTimeout(kick, 150); });
        W.addEventListener('focus', function () { setTimeout(kick, 150); });
        setInterval(function () { if (visible() && ctxs.length) kick(); }, 3000);

        /* ── <audio> اللي يرفضه iOS: نشغّله عبر AudioContext ── */
        var MP = W.HTMLMediaElement && W.HTMLMediaElement.prototype;
        if (!MP || !Native) return;
        var nPlay = MP.play, nPause = MP.pause;
        var buffers = {};   // url ← Promise<AudioBuffer>

        function decode(url) {
            if (!buffers[url]) {
                buffers[url] = fetch(url).then(function (r) {
                    if (!r.ok) throw new Error('http ' + r.status);
                    return r.arrayBuffer();
                }).then(function (ab) {
                    return new Promise(function (res, rej) { shared.decodeAudioData(ab, res, rej); });
                });
                buffers[url].catch(function () { delete buffers[url]; });
            }
            return buffers[url];
        }
        function stopFallback(el) {
            var f = el.__agpFb; el.__agpFb = null;
            if (f) { try { f.s.onended = null; f.s.stop(); } catch (e) {} }
        }
        function fire(el, type) { try { el.dispatchEvent(new Event(type)); } catch (e) {} }

        function srcOf(el) { return el.src || el.currentSrc; }

        function fallbackPlay(el) {
            var url = srcOf(el);
            if (!url || !shared || shared.state === 'closed') return Promise.resolve(false);
            if (shared.state !== 'running') { try { Native.prototype.resume.call(shared).catch(noop); } catch (e) {} }
            var token = el.__agpTok = (el.__agpTok || 0) + 1;
            return decode(url).then(function (buf) {
                if (token !== el.__agpTok || shared.state !== 'running' || url !== srcOf(el)) return false; // انوقف أو انلغى بالانتظار
                stopFallback(el);
                var g = shared.createGain(), s = shared.createBufferSource();
                g.gain.value = el.muted ? 0 : el.volume;
                s.buffer = buf; s.loop = !!el.loop;
                try { s.playbackRate.value = el.playbackRate || 1; } catch (e) {}
                s.connect(g); g.connect(shared.destination);
                var off = +el.currentTime || 0; if (off >= buf.duration) off = 0;
                s.start(0, off);
                el.__agpFb = { s: s, g: g, url: url };
                s.onended = function () { if (el.__agpFb && el.__agpFb.s === s) { el.__agpFb = null; fire(el, 'ended'); } };
                if (!el.__agpVol) {
                    el.__agpVol = true;
                    el.addEventListener('emptied', function () { var f = el.__agpFb; if (f && f.url !== srcOf(el)) stopFallback(el); }); // تغيّر الملف أو انشال
                    el.addEventListener('volumechange', function () { var f = el.__agpFb; if (f) f.g.gain.value = el.muted ? 0 : el.volume; });
                }
                fire(el, 'play'); fire(el, 'playing');
                return true;
            }).catch(function () { return false; });
        }

        // أزرار الكتم تسأل paused قبل ما توقف الصوت: وقت التشغيل البديل لازم ترجع false، وإلا ما ينكتم
        var dPaused = Object.getOwnPropertyDescriptor(MP, 'paused');
        if (dPaused && dPaused.get && dPaused.configurable) Object.defineProperty(MP, 'paused', {
            configurable: true, enumerable: dPaused.enumerable,
            get: function () { return this.__agpFb ? false : dPaused.get.call(this); }
        });

        /* ── فيديو الفوز: الصورة مكتومة، والصوت من AudioContext على وقت الفيديو ── */
        var dMuted = Object.getOwnPropertyDescriptor(MP, 'muted');
        var WIN_PAGE = /\/(games|discord-games)\//.test(location.pathname);
        var lastVid = null;   // صوت آخر فيديو بس (الصوت المفكوك كبير بالذاكرة)
        function setMuted(el, v) { dMuted.set.call(el, v); }

        function videoSound(url) {
            if (lastVid && lastVid.url === url) return lastVid.p;
            var me = lastVid = { url: url, p: decode(url) };
            delete buffers[url];
            me.p.catch(function () { if (lastVid === me) lastVid = null; });
            return me.p;
        }
        function vidStop(el) {
            var v = el.__agpV, s = v && v.s;
            if (s) { v.s = null; try { s.stop(); } catch (e) {} s.disconnect(); }
        }
        function vidButton(el, show) {
            var v = el.__agpV, b = v && v.btn;
            if (!show) { if (b) { v.btn = null; clearInterval(b.__agpT); b.remove(); } return; }
            if (!v || b) return;
            b = v.btn = D.createElement('button');
            b.type = 'button'; b.dir = 'rtl'; b.className = 'agp-vid-sound'; b.textContent = '🔇 اضغط للصوت';
            b.style.cssText = 'position:fixed;z-index:2147483647;transform:translate(-50%,-100%);margin:0;padding:10px 18px;border:1px solid rgba(255,255,255,.35);border-radius:999px;background:rgba(0,0,0,.82);color:#fff;font:700 15px/1.2 system-ui,sans-serif;white-space:nowrap;cursor:pointer';
            b.addEventListener('click', function (e) {
                e.stopPropagation();
                vidStop(el); vidButton(el, false);
                delete el.muted; el.__agpV = null;   // داخل لمسة: الفيديو نفسه يقدر يطلع بصوته
                setMuted(el, false);
                el.play().catch(noop);
            });
            // الزر برا اللعبة (بـbody) عشان ما يتصغّر معها ← نلحق مكان الفيديو، ونشيله لو راح الفيديو
            function place() {
                if (!el.isConnected) { vidButton(el, false); return; }
                var r = el.getBoundingClientRect(), host = D.fullscreenElement || D.webkitFullscreenElement || D.body;
                if (b.parentNode !== host) host.appendChild(b);
                b.style.display = r.width && r.height && getComputedStyle(el).visibility !== 'hidden' ? '' : 'none';
                b.style.left = (r.left + r.width / 2) + 'px';
                b.style.top = Math.max(50, Math.min(r.bottom, W.innerHeight) - 10) + 'px';
            }
            b.__agpT = setInterval(place, 300);
            place();
        }
        /** مع كل تقدّم بالفيديو: نشغّل الصوت لو جاهز، ونرجّعه على وقته لو تكرر الفيديو أو علّق. */
        function vidSync(el) {
            var v = el.__agpV;
            if (!v || v.want || dPaused.get.call(el) || !el.isConnected) return;
            if (v.url !== srcOf(el)) { vidLoad(el); return; }
            if (!v.buf || !shared || shared.state !== 'running') return;
            var at = el.currentTime;
            if (v.s && Math.abs(v.off + shared.currentTime - v.t0 - at) < 0.3) return;
            vidStop(el);
            var s = shared.createBufferSource(), g = shared.createGain();
            g.gain.value = el.volume;
            s.buffer = v.buf; s.connect(g); g.connect(shared.destination);
            v.s = s; v.off = at; v.t0 = shared.currentTime;
            if (at < v.buf.duration) s.start(0, at); else s.start(0, v.buf.duration); // الصوت أقصر من الفيديو: سكوت لين يتكرر
            vidButton(el, false);
        }
        function vidLoad(el) {
            var v = el.__agpV, url = srcOf(el);
            vidStop(el);
            v.url = url; v.buf = null;
            function late() {
                var mute = el.audioTracks && el.readyState >= 1 && !el.audioTracks.length; // فيديو بدون صوت أصلاً
                if (el.__agpV === v && v.url === url && !v.want && !v.s && !mute && el.isConnected) vidButton(el, true);
            }
            setTimeout(late, 4000);
            if (!shared || shared.state === 'closed') { late(); return; }
            videoSound(url).then(function (buf) {
                if (el.__agpV !== v || v.url !== url) return;
                v.buf = buf; vidSync(el);
                if (shared.state !== 'running') late();
            }, late);
        }
        function vidStart(el) {
            var v = el.__agpV = { want: false, url: '', buf: null, s: null, btn: null, off: 0, t0: 0 };
            setMuted(el, true);
            // اللعبة تشوف الفيديو بصوته، وكتمها يوصل للصوت البديل
            Object.defineProperty(el, 'muted', {
                configurable: true,
                get: function () { return v.want; },
                set: function (m) {
                    v.want = !!m;
                    if (v.want) { vidStop(el); vidButton(el, false); } else vidSync(el);
                }
            });
            if (!el.__agpVidEv) {
                el.__agpVidEv = true;
                el.addEventListener('timeupdate', function () { vidSync(el); });
                el.addEventListener('pause', function () { vidStop(el); vidButton(el, false); }); // يطلع حتى لو انشال الفيديو من الصفحة
                el.addEventListener('emptied', function () { vidStop(el); vidButton(el, false); });
            }
            if (shared && shared.state !== 'running') { try { Native.prototype.resume.call(shared).catch(noop); } catch (e) {} }
            vidLoad(el);
            // توفير الطاقة بالجوال يرفض حتى الفيديو المكتوم ← الزر يشغّله
            return nPlay.call(el).catch(function (e) { if (e && e.name === 'NotAllowedError') vidButton(el, true); else throw e; });
        }

        MP.play = function () {
            var el = this;
            var p;
            try { p = nPlay.apply(el, arguments); } catch (e) { p = Promise.reject(e); }
            if (WIN_PAGE && dMuted && dMuted.set && dPaused && el.loop && el instanceof W.HTMLVideoElement && !el.__agpV && !el.muted && p && p.catch) {
                return p.catch(function (err) {
                    if (!err || err.name !== 'NotAllowedError' || el.muted || el.__agpV) throw err;
                    return vidStart(el);
                });
            }
            if (!(el instanceof W.HTMLAudioElement) || !p || typeof p.then !== 'function') return p;
            stopFallback(el);
            return p.catch(function (err) {
                if (!err || err.name !== 'NotAllowedError') throw err;
                return fallbackPlay(el).then(function (ok) { if (!ok) throw err; });
            });
        };
        MP.pause = function () {
            this.__agpTok = (this.__agpTok || 0) + 1;
            stopFallback(this);
            if (this.__agpV) { vidStop(this); vidButton(this, false); }
            return nPause.apply(this, arguments);
        };
    }());

    /* ───────────────────────── 2) خفة الرسم ───────────────────────── */
    if (IOS) (function lite() {
        var st = D.createElement('style');
        st.id = 'agp-ios-lite';
        // !important يغلب حتى الستايل المكتوب داخل العنصر
        st.textContent = 'html.agp-lite *,html.agp-lite *::before,html.agp-lite *::after{-webkit-backdrop-filter:none!important;backdrop-filter:none!important}';
        // صفحات تستبدل <html> كامل بعد التحميل (login.html وinfo.html) تمسح الكلاس والستايل ← نرجّعهم
        function ensure() {
            var H = D.documentElement;
            if (!H) return;
            if (!H.classList.contains('agp-lite')) H.classList.add('agp-lite');
            if (!st.isConnected) (D.head || H).appendChild(st);
        }
        ensure();

        var MASK = 'radial-gradient(closest-side,#000,transparent)';
        var BLUR = /blur\(\s*([\d.]+)px\s*\)/gi;
        function maxBlur(f) { var m, r = 0; BLUR.lastIndex = 0; while ((m = BLUR.exec(f || ''))) r = Math.max(r, +m[1]); return r; }
        function soften(style) {
            var rest = String(style.filter).replace(BLUR, '').trim();
            style.setProperty('filter', rest || 'none', 'important');
            style.setProperty('-webkit-mask-image', MASK, 'important');
            style.setProperty('mask-image', MASK, 'important');
        }

        // توهج مضبب بستايل العنصر: كبير (20px+) وبدون أي محتوى ← قناع ناعم بدل الضبابية
        function scanInline() {
            var els = D.querySelectorAll('[style*="blur("]');
            for (var i = 0; i < els.length; i++) {
                var el = els[i];
                if (el.children.length || (el.textContent || '').trim()) continue;
                if (maxBlur(el.style.filter) >= 20) soften(el.style);
            }
        }
        // قواعد CSS فيها ضبابية كبيرة جداً (40px+) = توهجات زينة
        var seen = typeof WeakSet === 'function' ? new WeakSet() : null;
        function walk(rules) {
            for (var i = 0; rules && i < rules.length; i++) {
                var r = rules[i];
                if (r.style && r.style.filter && maxBlur(r.style.filter) >= 40) soften(r.style);
                else if (r.cssRules && !r.keyText) walk(r.cssRules);
            }
        }
        function scanSheets() {
            var sh = D.styleSheets;
            for (var i = 0; i < sh.length; i++) {
                var s = sh[i];
                if (seen && seen.has(s)) continue;
                try { walk(s.cssRules); if (seen) seen.add(s); } catch (e) { /* ملف من دومين ثاني */ }
            }
        }
        var t = 0;
        function scan() { t = 0; try { ensure(); scanSheets(); scanInline(); } catch (e) {} }
        function later() { if (!t) t = setTimeout(scan, 400); }
        function start() {
            scan();
            try { new MutationObserver(later).observe(D, { childList: true, subtree: true, attributes: true, attributeFilter: ['style'] }); } catch (e) {}
            W.addEventListener('load', later);
        }
        if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', start); else start();
    }());

    /* ───────────────────────── 3) آخر نسخة ───────────────────────── */
    (function freshness() {
        if (!W.fetch || location.protocol.indexOf('http') !== 0 || W.top !== W) return; // داخل iframe: الصفحة الأم تكفي
        var PATH = location.pathname;
        var GAME = /\/(games|discord-games|veyro|overlay|phone|prototypes)\//.test(PATH) ||
            /\/(phone-room|control|stream-studio|challenge|character-lab|admin-designs|new-year|new-year-edit|rc-sim)(\.html)?$/.test(PATH);
        var MIN = 60 * 1000, HOUR = 60 * MIN;
        var CHECK_EVERY = 15 * MIN;
        var GAME_AWAY = 12 * HOUR;  // صفحة لعبة: مخفية 12 ساعة = ما فيه مباراة
        var LONG_AWAY = 6 * HOUR;   // صفحة عادية: تتحدث بعد غياب 6 ساعات حتى بدون نسخة جديدة
        var USED = 6 * HOUR;        // لمس الصفحة بآخر 6 ساعات = احتمال فيها شغل ما انحفظ
        var IDLE = MIN;

        var base = null, latest = null, lastCheck = 0, hiddenAt = 0, lastTouch = Date.now(), lastUse = 0, pending = false;
        var hasFile = false, edited = [];

        // تاريخ أقدم من تاريخنا (سيرفر توزيع متأخر) مو نسخة جديدة
        function newer(a, b) { var x = Date.parse(a), y = Date.parse(b); return x && y ? x > y : a !== b; }
        /** ترجع: فيه نسخة أجدد؟ أو null لو ما قدرنا نفحص (مثلاً ما فيه نت). */
        function check() {
            lastCheck = Date.now();
            return fetch(ROOT + 'agp-version.txt?t=' + Date.now(), { method: 'HEAD', cache: 'no-store' }).then(function (r) {
                var v = r.ok ? (r.headers.get('last-modified') || r.headers.get('etag')) : null;
                if (!v) return null;
                if (base === null) base = v;
                latest = v;
                pending = newer(latest, base);
                return pending;
            }).catch(function () { return null; });
        }

        function some(list, fn) { return Array.prototype.some.call(list, fn); }
        function shown(el) { return !!(el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden'); }
        function filled(el) {
            if (/^(checkbox|radio)$/.test(el.type)) return el.checked !== el.defaultChecked;
            return el.isContentEditable ? !!(el.textContent || '').trim() : !!el.value;
        }
        /** فيه شغل للمستخدم يضيع لو عدنا تحميل الصفحة؟ */
        function busy() {
            if (hasFile || (lastUse && Date.now() - lastUse < USED)) return true;
            var a = D.activeElement;
            if (a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable)) return true;
            if (edited.some(function (el) { return el.isConnected && filled(el); })) return true;
            if (some(D.querySelectorAll('textarea'), function (el) { return el.value && el.value !== el.defaultValue; })) return true;
            // نافذة مفتوحة (دفع، سلة، تعديل...). إعلان اليوم (agp-dn) والعروض (agp-an) تطلع لحالها فما تنحسب
            if (some(D.querySelectorAll('dialog[open],[role="dialog"],[aria-modal="true"]'), function (el) { return !/(^|\s)agp-(dn|an)(\s|$)/.test(el.className) && shown(el); })) return true;
            if (D.pictureInPictureElement) return true;
            return some(D.querySelectorAll('video,audio'), function (el) { return !el.paused && !el.ended && !el.muted; });
        }
        function reload() {
            // ما نعيد التحميل مرتين لنفس النسخة (لو صار شي غريب ما ندخل بحلقة)
            var key = 'agp:ios-care:reloaded', mark = PATH + '|' + latest;
            try { if (W.sessionStorage.getItem(key) === mark) return; W.sessionStorage.setItem(key, mark); } catch (e) { return; }
            location.reload();
        }
        /** نفحص، ونحدّث لو فيه نسخة أجدد (أو always)، بشرط الصفحة قدامه وما فيها شغل بعد ما وصل الرد. */
        function refresh(always) {
            check().then(function (n) { if (n !== null && (n || always) && visible() && !busy()) reload(); });
        }

        D.addEventListener('visibilitychange', function () {
            if (!visible()) { hiddenAt = Date.now(); return; }
            var away = hiddenAt ? Date.now() - hiddenAt : 0;
            hiddenAt = 0;
            if (!GAME) refresh(away >= LONG_AWAY);
            else if (away >= GAME_AWAY) refresh(false);
        });
        W.addEventListener('pageshow', function (e) {
            // صفحة رجعت من ذاكرة سفاري (زر الرجوع أو استعادة تبويب)
            if (e.persisted && !GAME) refresh(false);
        });
        ['pointerdown', 'keydown', 'scroll'].forEach(function (t) {
            D.addEventListener(t, function () { lastTouch = Date.now(); }, { capture: true, passive: true });
        });
        // استخدام فعلي: ضغطة أو سحب أو كتابة أو اختيار (التمرير يطلع pointercancel بدل pointerup)
        ['pointerup', 'click', 'keydown', 'input', 'change', 'drop'].forEach(function (t) {
            D.addEventListener(t, function (e) {
                if (!e.isTrusted) return;
                lastUse = lastTouch = Date.now();
                var el = e.target;
                if (t !== 'input' && t !== 'change') return;
                if (el.type === 'file') hasFile = true;
                else if (edited.indexOf(el) === -1) edited.push(el);
            }, { capture: true, passive: true });
        });
        setInterval(function () {
            if (!visible() || GAME) return;
            if (Date.now() - lastCheck >= CHECK_EVERY) check();
            if (pending && Date.now() - lastTouch >= IDLE && !busy()) reload();
        }, 20 * 1000);

        check();
    }());
}());
