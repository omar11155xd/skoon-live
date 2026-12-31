/**
 * سلة المتجر ودفعه (frames.html و pricing.html): الدفع عبر زيرو بتبويب ثاني، والمنتج
 * ينضاف لحساب المشتري تلقائياً بدون كود. ومعها كود الخصم و«طلباتي».
 *
 * data-direct="<key>" = شراء مباشر، data-cart="<key>" = أضف للسلة، data-orders = طلباتي.
 * data-gift="<key>" = إهداء: المشتري يدفع والمنتج يروح لحساب ثاني (بالآيدي أو يوزر تيك توك).
 * الآيدي المميز: المشتري يختار رقمه (openPick)، ويأكّد ويحط كود الخصم (confirmPick)، وبعد الدفع يصير آيديه مباشرة.
 * data-pid="<رقم>" مع data-direct = الرقم مختار من البحث، يروح للتأكيد على طول.
 * المنتجات وأسعارها من GET /api/store (backend/store/store-service.js). لو الدفع مو مفتوح
 * لهذا الزائر ready ترجع false والصفحة تبقى على أزرار سلة.
 * frames.html?ref=CODE = رابط مسوّق: كود الخصم ينحفظ وينطبق لحاله.
 * يعتمد على auth/auth-client.js و js/agp-site.js و js/agp-premium-id.js.
 */
(function () {
  'use strict';
  var A = window.AGPAuth;
  var POLL_MS = 5000, MAX_POLLS = 120;   // 10 دقايق والصفحة ظاهرة، وبعدها الإشعار يسلّم لحاله
  var ERR = {
    unauthorized: 'سجّل دخولك أول عشان ينضاف المنتج لحسابك.',
    design_paid: 'هذا الطلب مدفوع من قبل، حدّث الصفحة.',
    already_owned: 'هذا المنتج موجود بحسابك من قبل.',
    recipient_owns: 'هذا المنتج موجود بحسابه من قبل، اختر له هدية ثانية.',
    recipient_not_found: 'ما لقينا حساب بهذا الآيدي أو اليوزر. يوزر تيك توك لازم يكون موثّق بالموقع.',
    gift_self: 'هذا حسابك أنت. للشراء لنفسك استخدم «شراء مباشر».',
    not_giftable: 'هذا المنتج ما ينهدى.',
    rate_limited: 'محاولات كثيرة، انتظر شوي وجرّب مرة ثانية.',
    one_plan_only: 'اختر باقة اشتراك وحدة بس.',
    sold_out: 'نفدت الكمية.',
    one_id_only: 'حسابك له آيدي واحد، فاختر آيدي مميز واحد بس بالطلب.',
    choose_id: 'اختر آيديك أول.',
    invalid_id: 'اكتب أرقام أو حروف بس، بدون مسافات ورموز، وبدون خلط عربي مع إنجليزي.',
    leading_zero: 'الآيدي ما يبدأ بصفر.',
    id_blocked: 'هذا الآيدي ممنوع، اختر غيره.',
    id_taken: 'الآيدي انأخذ أو محجوز لأحد يدفع الحين، اختر غيره.',
    product_unavailable: 'المنتج ما عاد متوفر، حدّث الصفحة.',
    invalid_coupon: 'كود الخصم غير صحيح أو موقوف، وشلناه. جرّب مرة ثانية.',
    invalid_total: 'أقل مبلغ للدفع ريال واحد.',
    payments_not_configured: 'الدفع غير متاح حالياً.',
    payment_gateway_error: 'تعذّر فتح صفحة الدفع، حاول مرة ثانية بعد شوي.'
  };
  var CART_KEY = 'agp-direct-cart', PENDING_KEY = 'agp-direct-pending', PENDING_MS = 24 * 3600 * 1000;
  var COUPON_KEY = 'agp-direct-coupon';
  // سفاري الآيفون والآيباد: التبويب الفاضي (window.open) كان ينقفل وتتحدث صفحة المتجر بدون دفع،
  // فهناك نجهّز الرابط أول، والمشتري يفتحه بضغطة على رابط عادي
  var IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var store = null, products = null, box = null, cur = null, busy = false, lastFocus = null, fab = null;

  function load(k, d) { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } }
  function save(k, v) { try { if (v) localStorage.setItem(k, JSON.stringify(v)); else localStorage.removeItem(k); } catch (e) { /* التخزين مقفول */ } }
  function cart() { return [].concat(load(CART_KEY, [])).filter(function (s) { return products && products[s]; }); }
  function setCart(list) { save(CART_KEY, list.length ? list : null); sync(); }
  function removeSkus(skus) { setCart(cart().filter(function (s) { return skus.indexOf(s) === -1; })); }
  function names(skus) { return skus.map(function (s) { return '«' + products[s].name + '»'; }).join(' و'); }
  function money(n) { return (Math.round(n * 100) / 100).toFixed(2) + ' ر.س'; }

  function req(path, body) { return A.request('/api/store' + path, body ? { method: 'POST', body: body } : { method: 'GET' }); }
  function coupon() { return load(COUPON_KEY, null); }   // {code, pct} — pct ينعرف بعد التحقق من الخادم
  function checkCoupon(code) {
    return req('/coupon', { code: code }).then(function (r) {
      if (r && r.success) save(COUPON_KEY, { code: r.code, pct: r.pct });
      else if (r && r.error === 'invalid_coupon') save(COUPON_KEY, null);
      return r;
    });
  }

  function signedIn() { return Boolean(A && A.getToken && A.getToken()); }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }
  function link(text, href, cls) { var a = el('a', cls, text); a.href = href; return a; }

  /* ---------- النافذة ---------- */

  function show(title, text, actions, orderId, tone) {
    if (!box) {
      box = el('div', 'dp'); box.hidden = true;
      box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-labelledby', 'dp-t');
      document.body.appendChild(box);
      document.addEventListener('keydown', function (e) {
        if (box.hidden) return;
        if (e.key === 'Escape') { e.stopImmediatePropagation(); close(); return; }
        if (e.key !== 'Tab') return;
        var f = box.querySelectorAll('a,button,input'), first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }, true);
    }
    if (box.hidden) lastFocus = document.activeElement;
    var card = el('div', 'dp-box' + (tone ? ' is-' + tone : ''));
    var h = el('h2', '', title); h.id = 'dp-t';
    var p = el('p', '', text); p.setAttribute('role', 'status');
    card.append(h, p);
    if (orderId) { var o = el('div', 'dp-no'); o.append(el('span', '', 'رقم الطلب')); var n = el('b', '', '#' + orderId); n.dir = 'ltr'; o.append(n); card.append(o); }
    var acts = el('div', 'dp-acts');
    actions.forEach(function (a) { acts.append(a); });
    card.append(acts);
    box.replaceChildren(card);
    box.hidden = false;
    (acts.firstChild || card).focus();
  }
  function close() { cur = null; if (box) box.hidden = true; if (lastFocus && lastFocus.focus) lastFocus.focus(); }
  function closeBtn(text) { var b = el('button', 'btn btn-ghost', text); b.type = 'button'; b.addEventListener('click', close); return b; }
  function fail(code, detail, sku) { show('ما تم الشراء', (sku && products[sku] ? names([sku]) + ': ' : '') + (ERR[code] || 'صار خطأ، حاول مرة ثانية.') + (detail ? ' — ' + detail : ''), [closeBtn('إغلاق')], null, 'err'); }

  /* ---------- الشراء ---------- */

  function needLogin() {
    if (signedIn()) return false;
    if (box && !box.hidden) close();
    if (window.AGPSite) window.AGPSite.openAuth(); else location.href = 'login.html';
    return true;
  }

  // gift (اختياري): { name, customId, fromCart } — المهدى له بعد ما تأكد منه المشتري
  // pick (اختياري): { sku, id } — رقم الآيدي المميز اللي أكّده المشتري
  function buy(skus, gift, pick) {
    if (busy || !products || !skus.length) return;
    if (needLogin()) return;
    var pidSku = !gift && !pick && skus.filter(function (s) { return products[s].pidTier; })[0];
    if (pidSku) { openPick(skus, pidSku); return; }
    // التبويب ينفتح مع الضغطة نفسها عشان المتصفح ما يحظره
    var tab = IOS ? null : window.open('', '_blank');
    if (IOS) show('لحظة', 'جاري تجهيز صفحة الدفع…', []);
    busy = true;
    var cp = coupon(), pids = {};
    if (pick) pids[pick.sku] = pick.id;
    req('/checkout', { items: skus, pids: pids, coupon: cp ? cp.code : '', giftTo: gift ? '#' + gift.customId : undefined }).then(function (r) {
      busy = false;
      // فتح رابط قبل ودفعه وما وصلنا التأكيد: ما نفتح له دفع ثاني
      if (r && r.success && r.paid) {
        if (tab) tab.close();
        cur = { skus: skus, gift: gift, orderId: r.orderId, polls: 0 };
        save(PENDING_KEY, { skus: skus, gift: gift, orderId: r.orderId, at: Date.now() });
        show('طلبك مدفوع من قبل', 'ما تحتاج تدفع مرة ثانية، ' + (gift ? 'جاري توصيل الهدية.' : 'جاري إضافته لحسابك.'), [closeBtn('إغلاق')], r.orderId);
        poll(cur);
        return;
      }
      if (!r || !r.success || !r.redirectUrl) { if (tab) tab.close(); if (r && r.error === 'invalid_coupon') save(COUPON_KEY, null); if (pick && r && /^id_(taken|blocked)$/.test(r.error)) { openPick(skus, pick.sku, ERR[r.error]); return; } fail(r && r.error, r && r.detail, r && r.key); return; }
      if (tab) { tab.opener = null; tab.location.href = r.redirectUrl; }
      cur = { skus: skus, gift: gift, pick: pick, coupon: cp && cp.code, orderId: r.orderId, url: r.redirectUrl, polls: 0 };
      // لو الصفحة تسكّرت أو تحدّثت: ننظّف السلة ونعلمه أول ما يرجع (resume)
      save(PENDING_KEY, { skus: skus, gift: gift, orderId: r.orderId, at: Date.now() });
      waiting();
      poll(cur);
    }, function () { busy = false; if (tab) tab.close(); fail(); });
  }

  function isDesign(skus) { return /^design:/.test(skus[0] || ''); }
  var onPaid = null;

  function waiting() {
    var a = link('افتح صفحة الدفع', cur.url, 'btn btn-primary'); a.target = '_blank'; a.rel = 'noopener noreferrer';
    var acts = [a, closeBtn('إغلاق')];
    // احتياط لو التبويب الجديد ما اشتغل: ندفع بنفس الصفحة، ولما يرجع resume() يعلمه بالنتيجة
    if (IOS) acts.splice(1, 0, link('ما فتحت؟ افتحها هنا', cur.url, 'btn btn-secondary'));
    show(IOS ? 'صفحة الدفع جاهزة' : 'كمّل الدفع بالتبويب الثاني', (isDesign(cur.skus) ? 'أول ما يتأكد الدفع يوصلنا طلبك ونبدأ.' : cur.pick && cur.skus.length === 1 ? 'أول ما يتأكد الدفع يصير آيديك #' + cur.pick.id + ' تلقائياً. محجوز لك 30 دقيقة.' : 'أول ما يتأكد الدفع ينضاف ' + names(cur.skus) + (cur.gift ? ' لحساب ' + cur.gift.name : ' لحسابك') + ' تلقائياً.') + (cur.coupon ? ' انطبق كود الخصم ' + cur.coupon + '.' : ''), acts, cur.orderId);
  }

  function poll(c) {
    setTimeout(function () {
      if (cur !== c) return;
      if (document.hidden) { poll(c); return; }
      req('/order?id=' + encodeURIComponent(c.orderId)).then(function (r) {
        if (cur !== c) return;
        if (r && r.success && r.order.status === 'completed') { done(c, r); return; }
        if (++c.polls < MAX_POLLS) { poll(c); return; }
        show('ما وصلنا تأكيد الدفع للحين', 'لو انخصم المبلغ لا تدفع مرة ثانية، طلبك يكتمل لحاله أول ما يتأكد. ولو تأخر تواصل مع الدعم برقم الطلب.', [closeBtn('إغلاق')], c.orderId);
      }, function () { if (cur === c && ++c.polls < MAX_POLLS) poll(c); });
    }, POLL_MS);
  }

  function done(c, r) {
    var codes = r.premiumCodes || [], acts = [];
    if (isDesign(c.skus)) {
      cur = null; save(PENDING_KEY, null);
      var id = c.skus[0].slice(7), go;
      if (onPaid) { go = el('button', 'btn btn-primary', 'شوف طلبك'); go.type = 'button'; go.addEventListener('click', close); onPaid(); }
      else go = link('شوف طلبك', 'custom-design.html?id=' + id, 'btn btn-primary');
      show('تم الدفع ووصلنا طلبك', 'نبدأ تصميمك ونرسل لك أول ما تجهز المعاينة.', [go], c.orderId, 'ok');
      return;
    }
    if (c.gift) {
      cur = null; save(PENDING_KEY, null);
      if (c.gift.fromCart) removeSkus(c.skus);
      show('وصلت هديتك', 'انضاف ' + names(c.skus) + ' لحساب ' + c.gift.name + '، وبيطلع له تنبيه إنها هدية منك.', [closeBtn('تمام')], c.orderId, 'ok');
      return;
    }
    var got = ((r.order && r.order.items) || []).map(function (i) { return i.pidId; }).filter(Boolean)[0];
    var plan = c.skus.some(function (s) { return /^plan:/.test(s); });
    var items = c.skus.some(function (s) { return !/^(plan|pid):/.test(s) && products[s].group !== 'plan'; });
    cur = null;
    save(PENDING_KEY, null);
    removeSkus(c.skus);
    // دفع بعد ما انتهى حجزه وانأخذ رقمه: يختار غيره مباشرة (الكود ينقرا من الرابط)
    codes.forEach(function (code) { acts.push(link('اختر آيدي ثاني', 'redeem.html?code=' + encodeURIComponent(code), 'btn btn-primary')); });
    if (got && !codes.length) items = true;
    if (items) acts.push(link('افتح ملفك', 'profile.html', 'btn ' + (acts.length ? 'btn-secondary' : 'btn-primary')));
    if (plan) { acts.push(link('شوف اشتراكك', 'profile.html#subscription', 'btn ' + (acts.length ? 'btn-secondary' : 'btn-primary'))); }
    if (A.refreshUser) A.refreshUser();   // الاشتراك يحوّل الحساب لستريمر
    var text = codes.length ? 'وصل دفعك، بس الآيدي' + (got ? ' #' + got : '') + ' انأخذ قبله. اختر غيره من نفس الفئة.' + (c.skus.length > 1 ? ' وباقي طلبك انضاف لحسابك.' : '')
      : got && c.skus.length === 1 ? 'مبروك! صار آيديك #' + got + '.' : 'انضاف ' + names(c.skus) + ' لحسابك.' + (got ? ' وصار آيديك #' + got + '.' : '');
    show('تم الدفع بنجاح', text, acts.concat(closeBtn('إغلاق')), c.orderId, 'ok');
  }

  /** رجع للصفحة وعنده طلب ما شفنا نتيجته: لو اندفع نعلمه وننظّف السلة. */
  function resume() {
    var p = load(PENDING_KEY, null);
    if (!p || !signedIn()) return;
    if (!Array.isArray(p.skus) || Date.now() - p.at > PENDING_MS) { save(PENDING_KEY, null); return; }
    req('/order?id=' + encodeURIComponent(p.orderId)).then(function (r) {
      if (cur || (box && !box.hidden)) return;
      if (r && r.success && r.order.status === 'completed') done({ skus: p.skus.filter(function (s) { return products[s] || isDesign([s]); }), gift: p.gift, orderId: p.orderId }, r);
    }, function () {});
  }

  /* ---------- الآيدي المميز: 1) يختار الرقم  2) يأكّد ثم يدفع ---------- */

  var EXAMPLE = { 1: 'A', 2: 'A7', 3: 'KSA', 4: 'محمد', 5: 'AYMAN' };
  var DIGITS = { 1: 'خانة وحدة', 2: 'خانتين', 3: '3 خانات', 4: '4 خانات', 5: '5 خانات' };
  function badge(id, opts) { return window.AGPPremiumId.badge(id, opts); }

  function openPick(skus, sku, note) {
    var p = products[sku], seq = 0;
    show('اختر آيديك', p.name + ': ' + DIGITS[p.pidTier] + '، أرقام أو حروف عربية أو إنجليزية، وتقدر تخلط حروف مع أرقام. بعد الدفع يصير آيديك مباشرة، بدون كود.', [closeBtn('إلغاء')]);
    var f = el('form', 'dp-coupon dp-gift dp-pick'), lb = el('label', '', 'الآيدي اللي تبيه'), i = el('input'), b = el('button', 'btn btn-primary', 'ابحث'), m = el('p', 'dp-cmsg', note || ''), out = el('div', 'dp-nums');
    i.id = 'dp-pick-id'; lb.htmlFor = i.id; i.dir = 'auto'; i.maxLength = 12; i.autocomplete = 'off'; i.autocapitalize = 'characters'; i.spellcheck = false;
    i.placeholder = 'مثل ' + EXAMPLE[p.pidTier];
    m.setAttribute('role', 'alert'); b.type = 'submit';
    f.append(lb, i, b, m, out);
    box.querySelector('p').after(f);
    i.focus();
    function ask(query, id) {
      var n = ++seq;
      b.disabled = true;
      A.request('/api/store/premium-ids?' + query, { method: 'GET' }).then(function (r) {
        if (!f.isConnected || box.hidden || n !== seq) return;
        b.disabled = false;
        if (!r || !r.success) { m.textContent = (r && ERR[r.error]) || 'تعذّر البحث، حاول مرة ثانية.'; return; }
        if (id && r.available) { confirmPick(skus, sku, id); return; }
        if (id) m.textContent = (r.blocked ? '#' + id + ' ممنوع.' : '#' + id + ' مو متوفر.') + (r.groups.length ? ' اختر من المتوفرة:' : '');
        out.replaceChildren.apply(out, (r.groups || []).map(function (g) {
          var d = el('div'), row = el('div', 'dp-nums-r');
          g.ids.forEach(function (x) {
            var c = el('button'); c.type = 'button'; c.setAttribute('aria-label', 'اختر ' + x); c.append(badge(x));
            c.addEventListener('click', function () { confirmPick(skus, sku, x); });
            row.append(c);
          });
          d.append(el('small', '', g.title), row);
          return d;
        }));
      }, function () { if (n === seq) { b.disabled = false; m.textContent = 'تعذّر الاتصال، حاول مرة ثانية.'; } });
    }
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      if (b.disabled) return;
      var v = window.AGPPremiumId.clean(i.value);
      if (!v) { m.textContent = ERR.invalid_id; return; }
      i.value = v;
      if (v.charAt(0) === '0') { m.textContent = ERR.leading_zero; return; }
      if (v.length !== p.pidTier) { m.textContent = 'لازم يكون من ' + DIGITS[p.pidTier] + '.'; return; }
      m.textContent = '';
      ask('id=' + encodeURIComponent(v), v);
    });
    ask('tier=' + p.pidTier);
  }

  function confirmPick(skus, sku, id) {
    if (needLogin()) return;
    var again = function () { confirmPick(skus, sku, id); };
    var me = (A.getCachedUser && A.getCachedUser()) || {}, now = me.customId || me.custom_id;
    var pay = el('button', 'btn btn-primary', 'الدفع الآن'), back = el('button', 'btn btn-ghost', 'غيّر الآيدي');
    pay.type = back.type = 'button';
    pay.addEventListener('click', function () { buy(skus, null, { sku: sku, id: id }); });
    back.addEventListener('click', function () { openPick(skus, sku); });
    show('تأكد من آيديك', 'أول ما يتأكد الدفع يصير هذا آيدي حسابك مباشرة.', [pay, back]);
    var card = el('div', 'dp-to'), b = el('div', 'dp-pid-b'), keep = el('span', 'dp-to-what', 'آيديك الحالي ');
    b.append(badge(id, { large: true, label: true }));
    if (now) keep.append(el('bdi', '', '#' + now), ' ');
    keep.append('يبقى لك، وتبدّل بينها من بروفايلك.');
    card.append(b, keep);
    var sum = skus.reduce(function (a, s) { return a + products[s].price; }, 0), cp = coupon(), off = Math.round((sum - total(skus)) * 100) / 100;
    var ul = el('ul', 'dp-list');
    skus.forEach(function (s) { var li = el('li'); li.append(el('span', '', products[s].name), el('b', '', money(products[s].price))); ul.append(li); });
    if (off) ul.append(offRow(cp, off, again));
    var due = el('li', 'dp-sum'); due.append(el('span', '', 'المبلغ المطلوب'), el('b', '', money(sum - off)));
    ul.append(due);
    box.querySelector('p').after(card, ul);
    if (!off) ul.after(couponForm(again));
  }

  /* ---------- الإهداء: 1) لمين  2) تأكيد الاسم ثم الدفع ---------- */

  function total(skus) {
    var sum = skus.reduce(function (a, s) { return a + products[s].price; }, 0), cp = coupon();
    return sum - (cp && cp.pct ? Math.round(sum * cp.pct) / 100 : 0);
  }
  function openGift(skus, fromCart, typed) {
    if (!skus.length || needLogin()) return;
    show('إهداء ' + names(skus), 'أنت تدفع، والهدية تنضاف لحسابه مباشرة بعد الدفع.' + (skus.some(function (s) { return products[s].pidTier; }) ? ' الآيدي يختاره صاحب الهدية بنفسه.' : ''), [closeBtn('إلغاء')]);
    var f = el('form', 'dp-coupon dp-gift'), lb = el('label', '', 'آيدي البروفايل أو يوزر تيك توك'), i = el('input'), b = el('button', 'btn btn-primary', 'التالي'), m = el('p', 'dp-cmsg');
    i.id = 'dp-gift-to'; lb.htmlFor = i.id; i.placeholder = '12345678 أو @username'; i.dir = 'ltr'; i.maxLength = 60;
    i.autocomplete = 'off'; i.autocapitalize = 'none'; i.spellcheck = false; i.value = typed || '';
    m.setAttribute('role', 'alert'); b.type = 'submit';
    f.append(lb, i, b, m);
    box.querySelector('p').after(f);
    i.focus();
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var v = i.value.trim();
      if (!v || b.disabled) return;
      b.disabled = true; m.textContent = '';
      req('/gift/lookup', { to: v, items: skus }).then(function (r) {
        if (!f.isConnected || box.hidden) return;
        b.disabled = false;
        if (r && r.success) { confirmGift(skus, { name: r.to.name, customId: r.to.customId, fromCart: Boolean(fromCart) }, v, r.becomesStreamer); return; }
        m.textContent = (r && r.key && skus.length > 1 && products[r.key] ? names([r.key]) + ': ' : '') + ((r && ERR[r.error]) || 'صار خطأ، حاول مرة ثانية.');
      }, function () { b.disabled = false; m.textContent = 'تعذّر الاتصال، حاول مرة ثانية.'; });
    });
  }
  function confirmGift(skus, to, typed, becomesStreamer) {
    var pay = el('button', 'btn btn-primary', 'ادفع ' + money(total(skus))), back = el('button', 'btn btn-ghost', 'غيّر الحساب');
    pay.type = back.type = 'button';
    pay.addEventListener('click', function () { buy(skus, to); });
    back.addEventListener('click', function () { openGift(skus, to.fromCart, typed); });
    show('تأكد من صاحب الهدية', 'بعد الدفع تنضاف الهدية لهذا الحساب، وما تقدر تنقلها لحساب ثاني.', [pay, back]);
    var card = el('div', 'dp-to'), t = el('span'), id = el('small', '', '#' + to.customId);
    id.dir = 'auto';
    t.append(el('b', '', to.name), id);
    card.append(t, el('span', 'dp-to-what', names(skus)));
    if (becomesStreamer) card.append(el('span', 'dp-to-warn', 'هذا حساب لاعب، ومع الهدية يتحول لحساب ستريمر.'));
    box.querySelector('p').after(card);
  }

  /* ---------- السلة ---------- */

  function openCart() {
    var list = cart();
    if (!list.length) { show('سلتك فاضية', 'أضف منتجات وارجع ادفعها كلها مرة وحدة.', [closeBtn('كمّل تسوّق')]); return; }
    var sum = list.reduce(function (a, s) { return a + products[s].price; }, 0), cp = coupon();
    var off = cp && cp.pct ? Math.round(sum * cp.pct) / 100 : 0;
    var pay = el('button', 'btn btn-primary', 'ادفع ' + money(sum - off));
    pay.type = 'button'; pay.addEventListener('click', function () { buy(cart()); });
    var acts = [pay];
    if (list.every(function (s) { return products[s].giftable; })) {
      var give = el('button', 'btn btn-secondary', 'إهداء السلة'); give.type = 'button';
      give.addEventListener('click', function () { openGift(cart(), true); });
      acts.push(give);
    }
    show('سلتك', '', acts.concat(closeBtn('كمّل تسوّق')));
    var ul = el('ul', 'dp-list');
    list.forEach(function (s) {
      var li = el('li'), x = el('button', 'dp-rm', 'حذف'); x.type = 'button'; x.setAttribute('aria-label', 'حذف ' + products[s].name);
      x.addEventListener('click', function () { removeSkus([s]); openCart(); });
      li.append(el('span', '', products[s].name), el('b', '', money(products[s].price)), x);
      ul.append(li);
    });
    if (off) ul.append(offRow(cp, off, openCart));
    box.querySelector('p').replaceWith(ul);
    if (!off) ul.after(couponForm(openCart));
  }

  // سطر الخصم المطبّق وخانة الكود: again = يعيد رسم النافذة اللي هم فيها (السلة أو confirmPick)
  function offRow(cp, off, again) {
    var li = el('li', 'dp-off'), rm = el('button', 'dp-rm', 'شيل الكود'); rm.type = 'button';
    rm.addEventListener('click', function () { save(COUPON_KEY, null); again(); });
    li.append(el('span', '', 'خصم ' + cp.pct + '% بكود ' + cp.code), el('b', '', '-' + money(off)), rm);
    return li;
  }

  function couponForm(again) {
    var f = el('form', 'dp-coupon'), i = el('input'), b = el('button', 'btn btn-secondary', 'طبّق'), m = el('p', 'dp-cmsg');
    i.placeholder = 'كود الخصم'; i.setAttribute('aria-label', 'كود الخصم'); i.dir = 'ltr'; i.autocomplete = 'off'; i.maxLength = 40;
    m.setAttribute('role', 'alert'); b.type = 'submit';
    f.append(i, b, m);
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      if (!i.value.trim() || b.disabled) return;
      b.disabled = true;
      checkCoupon(i.value.trim()).then(function (r) {
        if (!f.isConnected) return;
        if (r && r.success) { again(); return; }
        b.disabled = false;
        m.textContent = r && r.error === 'rate_limited' ? 'محاولات كثيرة، انتظر شوي.' : r && r.error === 'invalid_coupon' ? 'الكود غير صحيح أو موقوف.' : 'تعذّر التحقق من الكود، حاول مرة ثانية.';
      }, function () { b.disabled = false; m.textContent = 'تعذّر الاتصال، حاول مرة ثانية.'; });
    });
    return f;
  }

  /* ---------- طلباتي ---------- */

  function openOrders() {
    if (needLogin()) return;
    show('طلباتي', 'جاري التحميل…', [closeBtn('إغلاق')]);
    var card = box.firstChild;
    req('/orders').then(function (r) {
      if (box.firstChild !== card || box.hidden) return;
      var p = card.querySelector('p');
      if (!r || !r.success) { p.textContent = 'تعذّر تحميل طلباتك، حاول مرة ثانية.'; return; }
      if (!r.orders.length) { p.textContent = 'ما عندك طلبات للحين.'; return; }
      var ul = el('ul', 'dp-list dp-orders');
      r.orders.forEach(function (o) {
        var li = el('li'), t = el('span'), no = el('b', '', '#' + o.id); no.dir = 'ltr';
        t.append(no, el('small', '', new Date(o.createdAt).toLocaleDateString('ar-SA-u-ca-gregory-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' })),
          el('span', '', o.items.map(function (x) { return x.name; }).join('، ')));
        if (o.gift) t.append(el('small', 'dp-gifted', 'هدية إلى ' + (o.gift.name || 'حساب محذوف')));
        li.append(t, el('b', '', money(o.total)));
        ul.append(li);
      });
      if (r.orders.length > 5) {
        var q = el('input', 'dp-q'); q.type = 'search'; q.placeholder = 'ابحث برقم الطلب أو المنتج'; q.setAttribute('aria-label', q.placeholder);
        q.addEventListener('input', function () {
          var v = q.value.trim().replace(/^#/, '');
          Array.prototype.forEach.call(ul.children, function (li) { li.hidden = li.textContent.indexOf(v) === -1; });
        });
        p.before(q);
      }
      p.replaceWith(ul);
    }, function () { if (box.firstChild === card) card.querySelector('p').textContent = 'تعذّر الاتصال، حاول مرة ثانية.'; });
  }

  /** يحدّث زر السلة العائم وأزرار «أضف للسلة» (تنادى بعد كل رسم للبطاقات). */
  function sync() {
    var list = cart();
    Array.prototype.forEach.call(document.querySelectorAll('[data-cart]'), function (b) {
      var on = list.indexOf(b.getAttribute('data-cart')) !== -1;
      b.textContent = on ? 'بالسلة ✓' : 'أضف للسلة';
      b.classList.toggle('on', on);
    });
    if (!fab) {
      if (!list.length) return;
      fab = el('button', 'dp-fab'); fab.type = 'button'; fab.addEventListener('click', openCart);
      document.body.appendChild(fab);
    }
    fab.hidden = !list.length;
    fab.replaceChildren(el('span', '', 'السلة'), el('b', '', String(list.length)));
  }

  document.addEventListener('click', function (e) {
    if (e.target.closest && e.target.closest('[data-orders]')) { e.preventDefault(); openOrders(); return; }
    var b = e.target.closest && e.target.closest('[data-direct],[data-cart],[data-gift]');
    if (!b || !products) return;
    e.preventDefault();
    if (b.hasAttribute('data-gift')) { openGift([b.getAttribute('data-gift')]); return; }
    if (b.hasAttribute('data-direct')) {
      var d = b.getAttribute('data-direct'), n = b.getAttribute('data-pid');
      if (n && products[d].pidTier) confirmPick([d], d, n); else buy([d]);
      return;
    }
    var s = b.getAttribute('data-cart'), list = cart();
    if (list.indexOf(s) !== -1) { openCart(); return; }
    // وحدة من كل نوع بالسلة (اشتراك / متجر استريمر / آيدي مميز): الجديدة تحل محل القديمة
    var kind = function (k) { return products[k].pidTier ? 'pid' : /^plan:/.test(k) ? 'sub' : products[k].group === 'plan' ? 'plan' : ''; };
    if (kind(s)) list = list.filter(function (x) { return kind(x) !== kind(s); });
    setCart(list.concat(s));
    if (window.AGPSite) window.AGPSite.toast('انضاف للسلة');
  });
  window.addEventListener('storage', function (e) { if (e.key === CART_KEY && products) sync(); });

  function applyRef() {
    var ref = /[?&]ref=([^&]+)/.exec(location.search);
    if (!ref) return;
    try { ref = decodeURIComponent(ref[1]).slice(0, 40); } catch (e) { return; }
    checkCoupon(ref).then(function (r) {
      if (r && r.success && window.AGPSite) window.AGPSite.toast('انطبق كود الخصم ' + r.code + ' (' + r.pct + '%)');
    }, function () {});
  }
  if (location.hash === '#orders') setTimeout(openOrders, 0);

  window.AGPDirectPay = {
    /** Promise: true لو الدفع بالموقع مفتوح لهذا الزائر. */
    ready: (A && A.request ? req('') : Promise.resolve(null)).then(function (r) {
      if (r && r.success && r.enabled) {
        store = r; products = {};
        r.products.forEach(function (p) { products[p.key] = p; });
        sync(); resume(); applyRef();
      }
      return Boolean(products);
    }, function () { return false; }),
    sync: function () { if (products) sync(); },
    /** دفع طلب تصميم خاص (المفتاح 'design:<رقم>') — js/agp-custom-design.js */
    pay: function (key, name, done) { products[key] = { key: key, name: name, price: 0, group: 'design' }; onPaid = done; buy([key]); },
    has: function (key) { return Boolean(products && products[key]); },
    get: function (key) { return products && products[key]; },
    /** بيانات المتجر: products, categories, streamers, favorites. */
    store: function () { return store; }
  };
})();
