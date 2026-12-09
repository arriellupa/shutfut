/* =========================================================
   שותפות רשומה: ספירה לאחור, ציר הזמן, טופס פנייה, מקור הקמפיין, סרגל פעולה בטלפון
   ========================================================= */
(function () {
  'use strict';

  var lang = document.documentElement.lang === 'en' ? 'en' : 'he';
  var T = {
    he: {
      sending: 'שולח…',
      fail: 'לא הצלחנו לשלוח את הפנייה. אפשר לנסות שוב, או להתקשר אלינו ישירות: 03-6917878.',
      consent: 'יש לאשר את מדיניות הפרטיות',
      name: 'יש למלא שם',
      reach: 'יש להשאיר טלפון או דוא״ל',
      preview: 'זו תצוגה מקדימה, ולכן ההודעה לא נשלחה. באתר החי היא תגיע למייל kabala@lipka.co.il ותישמר בממשק הניהול.'
    },
    en: {
      sending: 'Sending…',
      fail: 'We could not send your message. Please try again, or call us directly: +972-3-6917878.',
      consent: 'Please accept the privacy policy',
      name: 'Please enter your name',
      reach: 'Please leave a phone number or email',
      preview: 'This is a preview, so nothing was sent. On the live site your message goes to the firm by email and is saved in the admin.'
    }
  }[lang];

  /* ---------- מקור הקמפיין (utm ו-gclid) נשמר לכל הביקור ---------- */
  var KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'gclid'];
  var source = {};
  try { source = JSON.parse(sessionStorage.getItem('sht_src') || '{}') || {}; } catch (e) { source = {}; }
  try {
    var qs = new URLSearchParams(location.search), found = false;
    KEYS.forEach(function (k) { var v = qs.get(k); if (v) { source[k] = v.slice(0, 160); found = true; } });
    if (found) sessionStorage.setItem('sht_src', JSON.stringify(source));
  } catch (e) { /* בלי אחסון: נשאר בזיכרון */ }

  /* ---------- מדידה בגוגל ----------
     המזהים מגיעים מהשרת (window.YPK_CFG), לפי מה שהוזן בממשק הניהול בלשונית "שיווק בגוגל".
     פנייה מהטופס, לחיצה על חיוג ולחיצה על וואטסאפ נשלחות כהמרות ל-Google Ads,
     כאירועים ל-Google Analytics, וכאירועי dataLayer ל-Tag Manager. */
  var CFG = window.YPK_CFG || {};
  function track(kind) {
    var gtag = window.gtag;
    try {
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push({ event: kind === 'form' ? 'lead_submitted' : 'contact_click', contact_method: kind, page_language: lang });
      if (typeof gtag !== 'function') return;
      var label = kind === 'form' ? CFG.lead : (CFG.call || '');
      if (CFG.ads && label) gtag('event', 'conversion', { send_to: CFG.ads + '/' + label, event_label: kind });
      if (CFG.ga4) gtag('event', kind === 'form' ? 'generate_lead' : 'contact_click', { method: kind, language: lang });
    } catch (e) { /* המדידה לא חוסמת את הדף */ }
  }
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href^="tel:"], a[href^="mailto:"]');
    if (a) track(a.href.indexOf('tel:') === 0 ? 'call' : 'email');
  });

  /* ---------- המועד האחרון: ימים שנותרו וסמן "היום" על ציר הזמן ---------- */
  (function () {
    var DEADLINE = new Date(2027, 2, 31);            // 31.3.2027, לפי הודעת רשות התאגידים מ-8.11.2026
    var START = new Date(2026, 8, 1);                // תחילת הציר: ספטמבר 2026
    var now = new Date();
    var today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    var days = Math.round((DEADLINE - today) / 864e5);
    var left = document.querySelectorAll('[data-days-left]');
    var label = document.querySelectorAll('[data-days-label]');
    Array.prototype.forEach.call(left, function (el) {
      el.textContent = days > 0 ? days.toLocaleString('he-IL') : days === 0 ? 'היום' : '0';
    });
    Array.prototype.forEach.call(label, function (el) {
      el.textContent = days > 1 ? 'ימים עד 31.3.2027' : days === 1 ? 'יום אחד עד 31.3.2027' : days === 0 ? 'זה היום האחרון של הארכה' : 'המועד שנקבע בהארכה חלף';
    });
    var mark = document.querySelector('.tl__ev--today');
    var line = document.querySelector('.tl');
    if (mark) {
      var pct = (today - START) / (DEADLINE - START) * 100;
      if (pct < 0 || pct > 100) { mark.hidden = true; if (line) line.style.setProperty('--today', pct < 0 ? 0 : 100); }
      else {
        mark.style.setProperty('--x', pct.toFixed(1));
        if (line) line.style.setProperty('--today', pct.toFixed(1));
        var d = mark.querySelector('[data-today]');
        if (d) d.textContent = today.toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric', year: 'numeric' });
      }
    }
  })();

  /* ---------- טופס ---------- */
  var started = Date.now();
  var form = document.getElementById('lead-form');
  if (form) {
    var msg = form.querySelector('.form__msg');
    var btn = form.querySelector('button[type="submit"]');
    var btnText = btn ? btn.textContent : '';

    var showErr = function (text, field) {
      msg.textContent = text; msg.hidden = false; msg.className = 'form__msg form__msg--err';
      if (field) field.focus();
    };

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      msg.hidden = true;
      var f = form.elements;
      var data = {
        name: f.name.value.trim(),
        phone: f.phone.value.trim(),
        email: f.email.value.trim(),
        business: f.business.value.trim(),
        topic: f.topic.value,
        message: f.message.value.trim(),
        consent: f.consent.checked,
        website: f.website.value,
        elapsed_ms: Date.now() - started,
        lang: lang,
        page: location.pathname,
        source: source
      };
      if (data.name.length < 2) return showErr(T.name, f.name);
      if (!data.phone && !data.email) return showErr(T.reach, f.phone);
      if (!data.consent) return showErr(T.consent, f.consent);

      // תצוגה מקדימה בלי שרת: מסבירים במקום לשלוח
      if (window.YPK_PREVIEW) {
        msg.textContent = T.preview; msg.className = 'form__msg'; msg.hidden = false;
        return;
      }

      btn.disabled = true; btn.textContent = T.sending;
      fetch('/api/lead', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      }).then(function (r) {
        return r.json().catch(function () { return { ok: false }; }).then(function (j) { return { status: r.status, body: j }; });
      }).then(function (res) {
        if (res.body && res.body.ok) {
          form.querySelector('.form__fields').hidden = true;
          var done = form.querySelector('.form__done');
          done.hidden = false; done.setAttribute('tabindex', '-1'); done.focus();
          track('form');
        } else {
          var err = res.body && res.body.error;
          showErr(err && err.length > 3 && err !== 'not_configured' && err !== 'server_error' ? err : T.fail);
        }
      }).catch(function () {
        showErr(T.fail);
      }).then(function () {
        btn.disabled = false; btn.textContent = btnText;
      });
    });
  }

  /* ---------- סרגל פעולה בטלפון: מופיע אחרי הגלילה מהגיבור ---------- */
  var dock = document.querySelector('.dock');
  var hero = document.querySelector('.hero');
  var contact = document.getElementById('contact');
  if (dock && hero && 'IntersectionObserver' in window) {
    var heroOut = false, contactIn = false;
    var update = function () { dock.classList.toggle('is-on', heroOut && !contactIn); };
    new IntersectionObserver(function (en) { heroOut = !en[0].isIntersecting; update(); }, { threshold: 0.05 }).observe(hero);
    if (contact) new IntersectionObserver(function (en) { contactIn = en[0].isIntersecting; update(); }, { threshold: 0.15 }).observe(contact);
  } else if (dock) {
    dock.classList.add('is-on');
  }
})();
