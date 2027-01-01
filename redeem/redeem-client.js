// redeem/redeem-client.js
(function () {
  const form =
    document.getElementById('rd-form') ||
    document.getElementById('redeemForm') ||
    document.querySelector('[data-redeem-form]') ||
    document.querySelector('form');

  const input =
    document.getElementById('rd-code') ||
    document.getElementById('redeemCodeInput') ||
    document.querySelector('input[name="code"]') ||
    document.querySelector('input[type="text"]');

  const btn =
    document.getElementById('rd-go') ||
    document.getElementById('redeemBtn') ||
    (form ? form.querySelector('button[type="submit"]') : null);

  const statusEl =
    document.getElementById('rd-result') ||
    document.getElementById('redeemMessage') ||
    document.querySelector('[data-redeem-status]');

  function showStatus(text, isError = false) {
    if (!statusEl) {
      alert(text);
      return;
    }
    statusEl.textContent = text;
    statusEl.style.color = isError ? '#ff8b8f' : '#5ce1a2';
  }

  if (!form || !input) return;

  form.addEventListener('submit', async (e) => {
    e.preventDefault();

    const code = (input.value || '').trim().toUpperCase();
    if (!code) {
      showStatus('يرجى إدخال كود التفعيل أولاً', true);
      return;
    }

    const token = localStorage.getItem('token');
    if (!token) {
      showStatus('يجب تسجيل الدخول أولاً قبل استرداد الكود، جاري التحويل...', true);
      setTimeout(() => {
        window.location.href = '/login.html';
      }, 900);
      return;
    }

    if (btn) btn.disabled = true;
    showStatus('جاري التحقق من الكود...');

    try {
      const res = await fetch('/api/redeem', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer ' + token
        },
        body: JSON.stringify({ code })
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok || !data.success) {
        showStatus(data.message || 'تعذر استرداد الكود', true);
        return;
      }

      const rewardText = data.reward
        ? ` (${data.reward.type}: ${data.reward.value})`
        : '';
      showStatus((data.message || 'تم تفعيل الكود بنجاح') + rewardText, false);
      input.value = '';
    } catch {
      showStatus('تعذر الاتصال بالخادم، حاول مرة أخرى', true);
    } finally {
      if (btn) btn.disabled = false;
    }
  });
})();
