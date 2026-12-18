'use strict';
/* ===================== جلسة الدخول =====================
   تُحفظ الجلسة على هذا الجهاز فقط (localStorage): لا تُزامَن مع السحابة ولا تدخل في النسخة الاحتياطية.
   - تبقى بعد إعادة تحميل الصفحة أو إغلاق التطبيق وفتحه، ويعود المستخدم لنفس الشاشة.
   - تنتهي بعد 12 ساعة أو عند الساعة 4 فجراً (بداية يوم عمل جديد)، أيهما أسبق.
   - تُلغى فوراً إذا تغيّر رمز المستخدم أو أُوقف أو حُذف، سواء من هذا الجهاز أو من جهاز المدير عبر المزامنة.
   - مربوطة بهذا الجهاز: نسخها إلى جهاز آخر لا يفتحها. */
const Sess = (() => {
  const KEY = 'solar-shop:session', VER = 1;
  const MAX_AGE = 12 * 3600e3;   // أقصى مدة للجلسة
  const DAY_START = 4;           // ساعة بداية يوم العمل
  const TICK = 60e3;             // فحص دوري للانتهاء

  const store = {
    get() { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; } },
    set(o) { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) { /* تخزين غير متاح: الجلسة تبقى في الذاكرة فقط */ } },
    del() { try { localStorage.removeItem(KEY); } catch (e) {} }
  };

  // أقرب الأجلين: 12 ساعة من الدخول، أو الساعة 4 فجراً التالية
  function expiry(now) {
    const cut = new Date(now); cut.setHours(DAY_START, 0, 0, 0);
    if (cut.getTime() <= now) cut.setDate(cut.getDate() + 1);
    return Math.min(now + MAX_AGE, cut.getTime());
  }
  // بصمة تتغير مع تغيّر رمز المستخدم أو الجهاز، فتُبطل الجلسة تلقائياً
  const keyOf = u => sha('session:' + S.device + ':' + u.id + ':' + u.pin);
  const uiState = () => ({ view: S.view, sub: S.sub, loc: S.loc });

  // تفحص الجلسة المحفوظة: { u } إن كانت صالحة، أو { why } بسبب رفضها
  async function check(s) {
    if (!s || s.v !== VER || s.dev !== S.device) return { why: 'none' };
    const now = Date.now();
    if (now >= s.exp || now < s.at - 5 * 60e3) return { why: 'expired' };   // انتهت، أو رُجعت ساعة الجهاز للخلف
    const u = byId('users', s.uid);
    if (!u || u.active === false) return { why: 'revoked' };
    if (s.k !== await keyOf(u)) return { why: 'changed' };
    return { u };
  }

  const MSG = {
    expired: 'انتهت مدة الجلسة. سجّل الدخول من جديد.',
    revoked: 'أُوقف هذا الحساب من المدير.',
    changed: 'تغيّر رمز الدخول. سجّل الدخول بالرمز الجديد.'
  };

  async function start(u) {
    const now = Date.now();
    store.set({ v: VER, uid: u.id, dev: S.device, k: await keyOf(u), at: now, exp: expiry(now), ui: uiState() });
  }
  // بعد تغيير المستخدم رمزه بنفسه: تُجدَّد البصمة مع الإبقاء على مدة الجلسة
  async function rekey(u) {
    const s = store.get();
    if (s && s.uid === u.id) { s.k = await keyOf(u); store.set(s); }
  }
  // تُستدعى مع كل عرض للشاشة ليعود المستخدم لنفس المكان بعد إعادة التحميل
  function save() {
    if (!S.user) return;
    const s = store.get();
    if (s && s.uid === S.user.id) { s.ui = uiState(); store.set(s); }
  }

  async function restore() {
    const s = store.get(), r = await check(s);
    if (!r.u) { store.del(); return false; }
    const u = r.u, x = s.ui || {};
    S.user = u;
    S.view = VIEWS[x.view] && (x.view !== 'settings' || u.role === 'manager') ? x.view : 'home';
    S.sub = x.sub && typeof x.sub === 'object' ? x.sub : {};
    S.loc = u.role === 'manager' ? (byId('locations', x.loc) ? x.loc : locs()[0]?.id) : u.location_id;
    return true;
  }

  // يُتحقق بعد كل مزامنة وعند العودة للتطبيق: هل ما زال المستخدم مسموحاً له؟
  async function verify() {
    if (!S.user) return true;
    const s = store.get();
    if (!s) return true;                 // التخزين غير متاح على هذا المتصفح: لا نُخرج المستخدم
    const r = await check(s);
    if (r.u) { S.user = r.u; return true; }
    end(MSG[r.why]);
    return false;
  }

  function end(msg) {
    store.del();
    S.user = null;
    if (typeof App !== 'undefined') App.close();
    renderLogin();
    if (msg) note(msg);
  }

  // فحص دوري، ولا يُقاطع المستخدم وهو يعمل داخل نافذة مفتوحة (فاتورة مثلاً)
  const modalOpen = () => !$('#modal').classList.contains('hidden') || !$('#dlg').classList.contains('hidden');
  const tick = () => { if (S.user && !modalOpen()) verify(); };
  setInterval(tick, TICK);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') tick(); });

  return { start, rekey, save, restore, verify, end, clear: store.del };
})();
