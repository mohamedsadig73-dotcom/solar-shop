'use strict';
/* ===================== السحب للتحديث =====================
   يمنع إعادة تحميل الصفحة التي يقوم بها المتصفح عند السحب من الأعلى، ويستبدلها بتحديث داخل التطبيق:
   مزامنة مع السحابة (إن كانت مربوطة) ثم إعادة عرض الشاشة الحالية — بدون فقدان الجلسة أو ما على الشاشة. */
(function () {
  const THRESHOLD = 72;    // مسافة السحب المطلوبة للتحديث
  const MAX_PULL = 120;    // أقصى نزول للمؤشر

  const el = document.createElement('div');
  el.className = 'ptr';
  el.setAttribute('role', 'status');
  el.setAttribute('aria-label', 'تحديث');
  el.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.34-5.66"/><path d="M20 4v4.5h-4.5"/></svg>';
  document.body.appendChild(el);
  const svg = el.firstChild;

  let y0 = null, x0 = 0, pull = 0, locked = false, busy = false, buzzed = false;

  const hidden = id => document.getElementById(id).classList.contains('hidden');
  const canStart = t =>
    S.user && !busy && hidden('modal') && hidden('dlg') &&
    (window.scrollY || document.documentElement.scrollTop) <= 0 &&
    !t.closest('input, textarea, select, [contenteditable]');   // السحب الأفقي على الشرائح يُستبعد بقفل الاتجاه أدناه

  function paint(d, animate) {
    el.style.transition = animate ? 'transform .25s cubic-bezier(.2,.9,.3,1), opacity .2s' : 'none';
    el.style.transform = `translate(-50%, ${d - 48}px)`;
    el.style.opacity = d > 4 ? Math.min(1, d / THRESHOLD) : 0;
    if (!busy) svg.style.transform = `rotate(${Math.min(1, d / THRESHOLD) * 270}deg)`;
    el.classList.toggle('ready', d >= THRESHOLD);
  }
  function reset() { y0 = null; pull = 0; locked = false; buzzed = false; paint(0, true); }

  document.addEventListener('touchstart', e => {
    if (e.touches.length !== 1 || !canStart(e.target)) { y0 = null; return; }
    y0 = e.touches[0].clientY; x0 = e.touches[0].clientX; pull = 0; locked = false;
  }, { passive: true });

  document.addEventListener('touchmove', e => {
    if (y0 === null) return;
    const dy = e.touches[0].clientY - y0, dx = e.touches[0].clientX - x0;
    if (!locked) {
      if (Math.abs(dx) > Math.abs(dy) || dy <= 0) { if (Math.abs(dx) > 8 || dy < -8) y0 = null; return; }   // سحب أفقي أو للأعلى: ليس تحديثاً
      locked = true;
    }
    if (dy <= 0) { pull = 0; paint(0); return; }
    e.preventDefault();                                  // يمنع إعادة التحميل وارتداد الصفحة من المتصفح
    pull = Math.min(MAX_PULL, dy * 0.55);                // مقاومة تدريجية مثل iOS
    if (pull >= THRESHOLD && !buzzed) { buzzed = true; navigator.vibrate?.(8); }
    if (pull < THRESHOLD) buzzed = false;
    paint(pull);
  }, { passive: false });

  async function refresh() {
    busy = true; el.classList.add('busy'); paint(THRESHOLD, true);
    const t0 = Date.now();
    try {
      if (typeof cloudOn === 'function' && cloudOn()) await syncNow(true);
      else note('تم التحديث');
      if (S.user && hidden('modal') && hidden('dlg')) render();   // يُعيد حساب أرقام اليوم حتى لو لم يصل جديد
    } finally {
      await new Promise(r => setTimeout(r, Math.max(0, 600 - (Date.now() - t0))));   // يبقى المؤشر ظاهراً لحظة حتى يلاحظ المستخدم التحديث
      busy = false; el.classList.remove('busy'); reset();
    }
  }

  const finish = () => {
    if (y0 === null || busy) return;
    if (locked && pull >= THRESHOLD) { y0 = null; refresh(); } else reset();
  };
  document.addEventListener('touchend', finish, { passive: true });
  document.addEventListener('touchcancel', reset, { passive: true });
})();
