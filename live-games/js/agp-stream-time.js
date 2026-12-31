/**
 * AGP STREAM TIME — وين يروح وقت الستريمر وهو يبث: يتصفح مكتبة الألعاب، أو
 * باللوبي والإعدادات، أو داخل اللعبة. البيانات للأدمن (admin.html ←
 * الإحصائيات ← إحصائيات الستريمرز ← «فحص اليوم» و«سجل الأيام»).
 *
 * auth/auth-client.js يحمّله لحاله بمكتبة الألعاب وصفحات الألعاب، فأي لعبة
 * جديدة تنحسب بدون كود. ينبض (POST /api/stream/activity) كل BEAT_MS وأول ما
 * تتغيّر المرحلة، بس لو فيه اتصال بث محفوظ (أو لعبة باركود). الخادم يتأكد إنه
 * يبث فعلاً (backend/stats/stream-activity.js).
 *
 * اللوبي ينعرف من شاشات js/agp-screens.js الظاهرة (.agps-std و.lob). لعبة
 * شاشاتها خاصة: حط class="agp-stage-lobby" على شاشة الإعدادات أو اللوبي، أو
 * window.AGPStreamTime.setStage(function () { return 'lobby' | 'game'; }).
 */
(function () {
    'use strict';
    if (window.AGPStreamTime || window.top !== window) return;

    var CONN_KEY = 'agp:agp-stream-connection';
    var BEAT_MS = 45000, WATCH_MS = 5000;
    // المشتركة أولاً، ثم إعدادات الألعاب اللي لها شاشة خاصة (الشل، تحدي الصور، خلية الحروف، حصيلة، الذيب)
    var LOBBY_UI = '.agps-std, .lob, .agp-stage-lobby, #lobby, #menu, #agp-shell-box[class*="settings-initial-box"], #agp-shell-box.agp-lobby-box, #pc-settings, .lc-scroll, .set-grid';
    // ألعاب كل شاشاتها بـindex.html — بغيرها index.html إعدادات اللعبة
    var ONE_PAGE = ['arena', 'birthday-party', 'formula-race', 'hasila', 'impostor', 'khazna', 'letters-cell', 'memory-challenge',
        'musical-chairs', 'photo-challenge', 'snakes-ladders', 'taq-taqiyah', 'wolf'];
    var stageFn = null, last = '', lastAt = 0, stopped = false;

    var path = location.pathname, m = /\/(?:discord-)?games\/([a-z0-9-]+)\/([^\/]*)$/i.exec(path);
    var game = m ? m[1].toLowerCase() : null, file = m ? m[2].toLowerCase() || 'index.html' : '';

    function saved() {
        try { var d = JSON.parse(localStorage.getItem(CONN_KEY) || 'null'); return d && d.username ? d : null; } catch (e) { return null; }
    }
    function visible(el) {
        if (!el.getClientRects().length) return false;
        var c = getComputedStyle(el);
        return c.visibility !== 'hidden' && Number(c.opacity) > 0.05;
    }
    function kind() {
        if (!game) return document.hidden ? null : 'browse';
        if (stageFn) { try { return stageFn() === 'lobby' ? 'lobby' : 'game'; } catch (e) { /* نكمل بالعام */ } }
        if (/^lobby/.test(file) || (/^index/.test(file) && ONE_PAGE.indexOf(game) < 0)) return 'lobby';
        return Array.prototype.some.call(document.querySelectorAll(LOBBY_UI), visible) ? 'lobby' : 'game';
    }
    function tick() {
        var A = window.AGPAuth, c = saved();
        if (stopped || !A || !A.getToken()) return;
        if (c ? c.platform === 'phone' : !window.AGPLivePresence) return;
        var k = kind();
        if (!k || (k === last && Date.now() - lastAt < BEAT_MS)) return;
        last = k; lastAt = Date.now();
        A.request('/api/stream/activity', { method: 'POST', body: { kind: k, game: game, platform: c ? c.platform || 'tiktok' : 'tiktok', username: c ? c.username : null } })
            .then(function (r) { if (r && r.error === 'not_streamer') stopped = true; }, function () {});
    }

    window.AGPStreamTime = { setStage: function (fn) { stageFn = typeof fn === 'function' ? fn : null; } };
    setTimeout(tick, 1500);
    setInterval(tick, WATCH_MS);
    document.addEventListener('visibilitychange', tick);
}());
