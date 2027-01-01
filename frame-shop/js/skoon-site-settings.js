(function () {
  const STORAGE_KEY = 'skoon_site_settings_v1';
  const FL_REGEX = /^FL-\d{5,15}$/i;

  const DEFAULTS = {
    brandName: 'سكون لايف',
    siteOrigin: window.location.origin,
    frameUrl: '/design-ur-frame/',
    telegramUrl: 'https://t.me/',
    supportUrl: '/support.html',
    termsUrl: '/terms.html',
    refundUrl: '/refund-policy.html',
    privacyUrl: '/privacy-policy.html',
    dataDeletionUrl: '/data-deletion.html',
    suggestUrl: '/suggest-ideas.html',
    tiktokHandle: '@skoonlive',
    tiktokUrl: 'https://www.tiktok.com/@skoonlive',
    whatsappDisplay: '0500000000',
    whatsappPhone: '966500000000',
    email: 'support@skoon.live',
    freelanceDoc: 'FL-000000000'
  };

  function normalizeSettings(raw) {
    const s = Object.assign({}, DEFAULTS, raw || {});
    s.freelanceDoc = String(s.freelanceDoc || DEFAULTS.freelanceDoc).trim().toUpperCase();
    if (!FL_REGEX.test(s.freelanceDoc)) {
      s.freelanceDoc = DEFAULTS.freelanceDoc;
    }

    const cleanPhone = String(s.whatsappPhone || '').replace(/\D/g, '');
    s.whatsappPhone = cleanPhone || DEFAULTS.whatsappPhone;

    if (s.frameUrl === '/design-frame/') {
      s.frameUrl = '/design-ur-frame/';
    }
    return s;
  }

  function applySettings(raw) {
    const s = normalizeSettings(raw);
    window.__SKOON_SETTINGS__ = s;

    document.querySelectorAll('[data-contact]').forEach((el) => {
      const key = el.getAttribute('data-contact');
      if (s[key] !== undefined) el.textContent = s[key];
    });

    document.querySelectorAll('[data-site-frame]').forEach((el) => {
      if (s.frameUrl) el.setAttribute('href', s.frameUrl);
    });

    document.querySelectorAll('[data-telegram-link]').forEach((el) => {
      if (s.telegramUrl) el.setAttribute('href', s.telegramUrl);
    });

    document.querySelectorAll('[data-site-link]').forEach((el) => {
      const key = el.getAttribute('data-site-link');
      if (s[key]) el.setAttribute('href', s[key]);
    });

    const tt = document.getElementById('contact-tiktok-link');
    if (tt && s.tiktokUrl) tt.setAttribute('href', s.tiktokUrl);

    const wa = document.getElementById('contact-whatsapp-link');
    if (wa) wa.setAttribute('href', `https://wa.me/${s.whatsappPhone}`);

    document.querySelectorAll('[data-copy-contact]').forEach((btn) => {
      if (btn.dataset.copyBound) return;
      btn.dataset.copyBound = '1';
      btn.addEventListener('click', () => {
        const key = btn.getAttribute('data-copy-contact');
        const val = (window.__SKOON_SETTINGS__ && window.__SKOON_SETTINGS__[key]) || '';
        if (val && navigator.clipboard) navigator.clipboard.writeText(val).catch(() => {});
      });
    });
  }

  function loadLocal() {
    try {
      const cached = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      applySettings(cached || DEFAULTS);
    } catch (_) {
      applySettings(DEFAULTS);
    }
  }

  loadLocal();

  fetch('/api/site-settings', { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : null))
    .then((data) => {
      if (data && data.settings) {
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(data.settings));
        } catch (_) {}
        applySettings(data.settings);
      }
    })
    .catch(() => {});
})();
