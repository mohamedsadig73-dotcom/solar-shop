'use strict';
/* ===================== أدوات عامة ===================== */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad = n => String(n).padStart(2, '0');
const dstr = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const today = () => dstr(new Date());
const monthStart = () => today().slice(0, 8) + '01';
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() :
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }));
const num = v => { const n = parseFloat(String(v ?? '').replace(/[,\s]/g, '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))); return isFinite(n) ? n : NaN; };
const round = (n, cur) => cur === 'USD' ? Math.round(n * 100) / 100 : Math.round(n);
function fmt(n, cur) {
  const v = round(n || 0, cur);
  return v.toLocaleString('en-US', { maximumFractionDigits: cur === 'USD' ? 2 : 0 }) + (cur === 'USD' ? ' $' : ' ج');
}
async function sha(p) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('solar-shop:' + p));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
}
/* ===================== رموز الدخول =====================
   PBKDF2-SHA256 بملح عشوائي لكل مستخدم و150 ألف دورة: تخمين الرمز من بصمته يصبح بطيئاً ومكلفاً،
   والرمز نفسه لا يُحفظ في أي مكان. الصيغة القديمة (SHA-256 بملح ثابت) تُقبل مرة واحدة وتُرقّى تلقائياً. */
const PIN_ITER = 150000;
const PIN_MIN = { manager: 6, employee: 4 };
const b64 = u8 => btoa(String.fromCharCode(...u8));
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
async function pbkdf2(pin, salt, iter) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  return b64(new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, k, 256)));
}
// مقارنة بزمن ثابت
const sameStr = (a, b) => { if (a.length !== b.length) return false; let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0; };
async function hashPin(pin) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2$${PIN_ITER}$${b64(salt)}$${await pbkdf2(pin, salt, PIN_ITER)}`;
}
async function checkPin(pin, stored) {
  stored = String(stored || '');
  if (!stored || !pin) return false;
  if (stored.startsWith('pbkdf2$')) {
    const [, it, salt, h] = stored.split('$');
    return sameStr(await pbkdf2(pin, unb64(salt), +it), h);
  }
  return sameStr(await sha(pin), stored);
}
const pinIsLegacy = stored => !String(stored || '').startsWith('pbkdf2$') || +String(stored).split('$')[1] < PIN_ITER;
// قواعد الرمز عند إنشائه أو تغييره (لا تُطبَّق على الرموز الحالية إلا عند تغييرها)
function pinProblem(pin, role) {
  const min = PIN_MIN[role] || 4, who = role === 'manager' ? 'رمز المدير' : 'الرمز';
  if (!/^\d+$/.test(pin)) return 'الرمز أرقام فقط';
  if (pin.length < min) return `${who} ${min} أرقام على الأقل`;
  if (/^(\d)\1+$/.test(pin) || '01234567890123456789'.includes(pin) || '98765432109876543210'.includes(pin)) return 'الرمز سهل التخمين: تجنّب الأرقام المتكررة أو المتسلسلة';
  return '';
}
/* قفل الدخول بعد المحاولات الخاطئة (على هذا الجهاز):
   5 محاولات خاطئة ← قفل 5 دقائق، ثم تتضاعف المدة مع كل خطأ جديد حتى ساعة. ينتهي العدّاد بأول دخول صحيح. */
const Lockout = (() => {
  const KEY = 'solar-shop:lockout', FREE = 5, BASE = 5 * 60e3, CAP = 60 * 60e3;
  const all = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { return {}; } };
  const save = o => { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) {} };
  return {
    wait(uid) { const r = all()[uid]; return r && r.until > Date.now() ? r.until - Date.now() : 0; },
    fail(uid) {
      const o = all(), r = o[uid] || { n: 0, until: 0 };
      r.n++;
      if (r.n >= FREE) r.until = Date.now() + Math.min(CAP, BASE * 2 ** (r.n - FREE));
      o[uid] = r; save(o);
      return { left: Math.max(0, FREE - r.n), wait: r.until > Date.now() ? r.until - Date.now() : 0 };
    },
    clear(uid) { const o = all(); if (o[uid]) { delete o[uid]; save(o); } }
  };
})();
const mins = ms => { const m = Math.ceil(ms / 60e3); return m === 1 ? 'دقيقة' : m === 2 ? 'دقيقتين' : m <= 10 ? m + ' دقائق' : m + ' دقيقة'; };

/* ===================== التخزين المحلي (IndexedDB) ===================== */
const STORES = ['meta', 'locations', 'users', 'cash_accounts', 'cash_moves', 'expense_categories', 'expenses', 'exchange_rates', 'day_closings', 'audit_log',
  'item_categories', 'items', 'stock_moves', 'stock_transfers', 'stocktakes', 'customers', 'quotes', 'invoices', 'bank_receivables', 'suppliers', 'purchase_orders', 'warranty_claims', 'engineers', 'price_changes'];
let db = null;
const S = { d: {}, user: null, loc: null, view: 'home', device: null, mem: false, f: {}, sub: {}, acc: null, photo: null, msave: null, lines: [], lk: '' };

function openDB() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('solar-shop', 7);
    r.onupgradeneeded = () => STORES.forEach(s => { if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s, { keyPath: 'id' }); });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
const idbAll = s => new Promise((res, rej) => { const q = db.transaction(s).objectStore(s).getAll(); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
const idbPut = (s, o) => new Promise((res, rej) => { const t = db.transaction(s, 'readwrite'); t.objectStore(s).put(o); t.oncomplete = res; t.onerror = () => rej(t.error); });
const idbClear = s => new Promise((res, rej) => { const t = db.transaction(s, 'readwrite'); t.objectStore(s).clear(); t.oncomplete = res; t.onerror = () => rej(t.error); });

const D = s => S.d[s] || (S.d[s] = []);
const byId = (s, id) => D(s).find(x => x.id === id);
async function loadAll() { for (const s of STORES) S.d[s] = S.mem ? D(s) : await idbAll(s); }
// ذاكرة مؤقتة للحسابات الثقيلة: تُفرَّغ تلقائياً عند أي تعديل في البيانات
S.ver = 0; let MEMO = {}, MEMO_V = -1;
function memo(k, fn) { if (MEMO_V !== S.ver) { MEMO = {}; MEMO_V = S.ver; } return k in MEMO ? MEMO[k] : (MEMO[k] = fn()); }
async function put(s, o, raw) {
  S.ver++;
  // أي تعديل محلي يُعلَّم «لم يُزامَن»؛ raw للكتابة القادمة من المزامنة نفسها
  if (!raw && !(s === 'meta' && typeof SYNC_SKIP !== 'undefined' && SYNC_SKIP.has(o.id))) { o.updated_at = new Date().toISOString(); o.synced_at = null; if (typeof scheduleSync === 'function') scheduleSync(); }
  const a = D(s), i = a.findIndex(x => x.id === o.id);
  if (i >= 0) a[i] = o; else a.push(o);
  if (!S.mem) await idbPut(s, o);
}
// كل سجل يحمل حقول المزامنة المشتركة
const rec = b => Object.assign({ id: uuid(), created_at: new Date().toISOString(), created_by: S.user?.id || null, device_id: S.device, synced_at: null }, b);
// بصمات الرموز لا تُنسخ إلى سجل العمليات: يُكتفى بإشارة أن الرمز تغيّر
const noPin = o => (o && typeof o === 'object' && 'pin' in o) ? { ...o, pin: '••••' } : o;
async function audit(action, store, id, before, after) {
  if (store === 'users') { before = noPin(before); after = noPin(after); }
  await put('audit_log', rec({ action, store, record_id: id, before: before ?? null, after: after ?? null }));
}
async function add(s, b, action) { const o = rec(b); await put(s, o); await audit(action || 'create', s, o.id, null, o); return o; }
async function upd(s, o, changes, action) {
  const before = JSON.parse(JSON.stringify(o));
  Object.assign(o, changes, { updated_at: new Date().toISOString(), updated_by: S.user?.id, synced_at: null });
  await put(s, o); await audit(action || 'update', s, o.id, before, o); return o;
}

/* ===================== منطق العمل ===================== */
const METHODS = [
  { k: 'cash', n: 'كاش', c: 'SDG' },
  { k: 'bankak', n: 'بنكك', c: 'SDG' },
  { k: 'fawry', n: 'فوري', c: 'SDG' },
  { k: 'intl', n: 'تحويلات خارجية', c: 'USD' }
];
const SEED_CATS = ['إيجار', 'رواتب', 'أجرة مهندس', 'ترحيل ونقل', 'وقود مولد', 'كهرباء واتصالات', 'جمارك وتخليص', 'صيانة المحل', 'ضيافة', 'أخرى'];
const MT = { opening: 'رصيد افتتاحي', income: 'مقبوضات', expense: 'مصروف', transfer_out: 'تحويل صادر', transfer_in: 'تحويل وارد', owner_draw: 'مسحوبات المالك', closing_diff: 'فرق تقفيل', reversal: 'إلغاء مصروف', sale: 'مبيعات', sale_cancel: 'إلغاء فاتورة', bank_collect: 'تحصيل من بنك', supplier_pay: 'سداد مورد', landed_cost: 'مصاريف شحن وجمارك', refund: 'مرتجع للزبون' };

const isMgr = () => S.user?.role === 'manager';
/* حسابات المدير المشتركة: بنكك وفوري حسابان واحدان لكل الفروع، وحساب التحويلات الخارجية (دولار) للمدير وحده.
   ليست تابعة لفرع (location_id = HQ)، فلا تدخل في تقفيل الفروع، ومعرّفاتها ثابتة لتتطابق بين الأجهزة. */
const HQ = 'hq', HQ_NAME = 'حسابات المدير';
const SHARED = [
  { id: 'acc-bankak', method: 'bankak', name: 'بنكك', currency: 'SDG', mgr_only: false, order: 0 },
  { id: 'acc-fawry', method: 'fawry', name: 'فوري', currency: 'SDG', mgr_only: false, order: 1 },
  { id: 'acc-intl', method: 'intl', name: 'تحويلات خارجية', currency: 'USD', mgr_only: true, order: 2 }];
const SHARED_M = SHARED.map(a => a.method);
const locName = id => id === HQ ? HQ_NAME : byId('locations', id)?.name || '—';
const userName = id => byId('users', id)?.name || '—';
const accName = a => a ? (a.name + (a.currency === 'USD' ? ' (دولار)' : '')) : '—';
const locs = () => D('locations').filter(l => l.active !== false).sort((a, b) => a.order - b.order);
const accs = loc => D('cash_accounts').filter(a => a.location_id === loc && a.active !== false).sort((a, b) => a.order - b.order);
const sharedAccs = () => accs(HQ);
const canSeeAcc = a => !!a && (!a.mgr_only || isMgr());
const inAccs = loc => accs(loc).concat(sharedAccs().filter(canSeeAcc));    // استلام مال: كاش الفرع + بنكك وفوري المدير (+ الخارجية للمدير)
const outAccs = loc => accs(loc).concat(isMgr() ? sharedAccs() : []);       // صرف مال: الموظف من خزن فرعه فقط
async function ensureShared() {
  for (const a of SHARED) if (!byId('cash_accounts', a.id)) { const o = rec({ ...a, location_id: HQ, active: true }); o.id = a.id; await put('cash_accounts', o); }
}
// تحويل الهيكل القديم (بنكك وفوري وخارجية لكل فرع) إلى حسابات المدير، مع نقل كل الحركات والمراجع
async function migrateShared() {
  if (!D('users').length) return;
  const old = D('cash_accounts').filter(a => a.location_id !== HQ && SHARED_M.includes(a.method) && a.active !== false);
  if (!old.length && SHARED.every(a => byId('cash_accounts', a.id))) return;
  await ensureShared();
  if (!old.length) return;
  const map = Object.fromEntries(old.map(a => [a.id, 'acc-' + a.method]));
  const fix = id => map[id] || id;
  for (const m of D('cash_moves').filter(m => map[m.account_id])) await put('cash_moves', { ...m, account_id: fix(m.account_id) });
  for (const e of D('expenses').filter(e => map[e.account_id])) await put('expenses', { ...e, account_id: fix(e.account_id) });
  for (const x of D('invoices').filter(x => x.payments.some(p => map[p.account_id]) || (x.returns || []).some(r => map[r.account_id])))
    await put('invoices', { ...x, payments: x.payments.map(p => ({ ...p, account_id: fix(p.account_id) })), returns: (x.returns || []).map(r => ({ ...r, account_id: fix(r.account_id) })) });
  for (const o of D('purchase_orders').filter(o => (o.payments || []).some(p => map[p.account_id])))
    await put('purchase_orders', { ...o, payments: o.payments.map(p => ({ ...p, account_id: fix(p.account_id) })) });
  for (const c of D('day_closings').filter(c => c.lines.some(l => map[l.account_id]))) await put('day_closings', { ...c, lines: c.lines.filter(l => !map[l.account_id]) });
  for (const a of old) await put('cash_accounts', { ...a, active: false, merged_into: map[a.id] });
}
const cats = () => D('expense_categories').filter(c => c.active !== false).sort((a, b) => a.order - b.order);
// بنود صرف للمدير وحده (الرواتب ونسب المهندسين): لا تظهر للموظف في نموذج المصروف
const MGR_CATS = ['رواتب', 'أجرة مهندس'];
const catAllowed = c => !!c && (isMgr() || !c.mgr_only);
async function ensureCatFlags() {   // مرة واحدة للبيانات القديمة: تعليم الرواتب ونسب المهندسين كبنود للمدير
  for (const c of D('expense_categories')) if (c.mgr_only === undefined && MGR_CATS.includes(c.name)) await put('expense_categories', { ...c, mgr_only: true });
}

function rateFor(date) {
  const r = D('exchange_rates').filter(x => x.date <= date)
    .sort((a, b) => a.date !== b.date ? (a.date < b.date ? 1 : -1) : ((a.updated_at || a.created_at) < (b.updated_at || b.created_at) ? 1 : -1))[0];
  return r || null;
}
const todayRate = () => { const r = rateFor(today()); return r && r.date === today() ? r : null; };

// الرصيد يبدأ من آخر تقفيل معتمد بدل جمع كل الحركات منذ البداية
const movesOf = acc => memo('mv:' + acc, () => D('cash_moves').filter(m => m.account_id === acc));
function snapBefore(acc, d, inclusive) {
  return memo('sn:' + acc + '|' + d + '|' + inclusive, () => {
    const a = byId('cash_accounts', acc); if (!a) return null;
    let best = null;
    for (const c of D('day_closings')) {
      if (c.location_id !== a.location_id || c.status !== 'approved' || (inclusive ? c.date > d : c.date >= d) || (best && c.date <= best.date)) continue;
      const l = c.lines.find(x => x.account_id === acc);
      if (l && typeof l.actual === 'number') best = { date: c.date, v: l.actual };
    }
    return best;
  });
}
function bal(acc, upto) {
  return memo('b:' + acc + '|' + (upto || ''), () => {
    const sn = snapBefore(acc, upto || '9999-12-31', true);
    return movesOf(acc).filter(m => (!sn || m.date > sn.date) && (!upto || m.date <= upto)).reduce((s, m) => s + m.amount, sn ? sn.v : 0);
  });
}
function balBefore(acc, d) {
  return memo('bb:' + acc + '|' + d, () => {
    const sn = snapBefore(acc, d, false);
    return movesOf(acc).filter(m => (!sn || m.date > sn.date) && m.date < d).reduce((s, m) => s + m.amount, sn ? sn.v : 0);
  });
}
const balRaw = acc => D('cash_moves').filter(m => m.account_id === acc).reduce((s, m) => s + m.amount, 0);
const devLetter = () => byId('meta', 'device')?.letter || 'A';
const dayMoves = (acc, d) => D('cash_moves').filter(m => m.account_id === acc && m.date === d);
const closingOf = (loc, d) => D('day_closings').find(c => c.location_id === loc && c.date === d);
const locked = (loc, d) => closingOf(loc, d)?.status === 'approved';
const unsynced = () => STORES.filter(s => s !== 'meta').reduce((n, s) => n + D(s).filter(x => !x.synced_at).length, 0);

async function addMove(b) { return add('cash_moves', b, 'move:' + b.type); }

/* ===================== الأيقونات (SVG بخط واحد) ===================== */
const ICONS = {
  home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>',
  receipt: '<path d="M6 2h12v20l-3-2-3 2-3-2-3 2z"/><path d="M9 7h6M9 11h6M9 15h4"/>',
  box: '<path d="M21 8 12 3 3 8v8l9 5 9-5z"/><path d="m3 8 9 5 9-5M12 13v8"/>',
  wallet: '<rect x="2" y="6" width="20" height="15" rx="3"/><path d="M2 11h20M16 16h2M6 6l9-3 2 3"/>',
  chart: '<path d="M4 20V11M10 20V5M16 20v-8M21 20H3"/>',
  sliders: '<path d="M4 6h10M18 6h2M16 4v4M4 12h4M12 12h8M10 10v4M4 18h12M20 18h0M18 16v4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  pin: '<path d="M12 21s-7-6.5-7-12a7 7 0 0 1 14 0c0 5.5-7 12-7 12z"/><circle cx="12" cy="9" r="2.5"/>',
  cloud: '<path d="M7 18h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.1 9.1 4.5 4.5 0 0 0 7 18z"/>',
  quote: '<path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>',
  minus: '<circle cx="12" cy="12" r="9"/><path d="M8 12h8"/>',
  check: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
  truck: '<path d="M1 6h13v10H1zM14 9h4l3 3v4h-7"/><circle cx="5.5" cy="18" r="2"/><circle cx="17.5" cy="18" r="2"/>',
  bolt: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>',
  logout: '<path d="M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 17l-5-5 5-5M5 12h11"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>',
  alert: '<path d="M12 3 2 21h20z"/><path d="M12 10v5M12 18h.01"/>',
  chat: '<path d="M21 12a8.5 8.5 0 0 1-12.6 7.4L3 21l1.6-5.4A8.5 8.5 0 1 1 21 12z"/>',
  print: '<path d="M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M6 14h12v8H6z"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/>'
};
const icon = n => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] || ''}</svg>`;

/* ===================== النوافذ ===================== */
function modal(title, body, onSave, saveLabel) {
  S.msave = onSave || null;
  $('#sheet').innerHTML = `<div class="grab"></div><div class="sheet-h"><h3>${esc(title)}</h3><button class="iconbtn" aria-label="إغلاق" onclick="App.close()">${icon('x')}</button></div>
    <div>${body}</div><div class="err" id="merr"></div>
    ${onSave ? `<button class="btn pri" style="width:100%;margin-top:14px;min-height:50px;font-size:16px" id="msave" onclick="App.save()">${esc(saveLabel || 'حفظ')}</button>` : ''}`;
  $('#sheet').scrollTop = 0;
  $('#modal').classList.remove('hidden');
}
// نوافذ تأكيد داخل التطبيق بدل alert/confirm/prompt
function dialog(msg, withText) {
  return new Promise(res => {
    $('#dsheet').innerHTML = `<p style="margin:0 0 12px;font-size:16px;text-align:center;font-weight:500">${esc(msg)}</p>${withText ? '<input id="d_t">' : ''}
      <div class="row" style="margin-top:14px"><button class="btn sp" id="d_no">رجوع</button><button class="btn pri sp" id="d_ok">${withText ? 'متابعة' : 'نعم، متابعة'}</button></div>`;
    $('#dlg').classList.remove('hidden');
    const done = r => { $('#dlg').classList.add('hidden'); res(r); };
    $('#d_ok').onclick = () => { if (withText) { const t = $('#d_t').value.trim(); if (!t) return $('#d_t').focus(); done(t); } else done(true); };
    $('#d_no').onclick = () => done(withText ? null : false);
    if (withText) setTimeout(() => $('#d_t').focus(), 50);
  });
}
const ask = m => dialog(m, false);
const askText = m => dialog(m, true);
function note(m) { const t = document.createElement('div'); t.className = 'toast'; t.textContent = m; document.body.appendChild(t); setTimeout(() => t.remove(), 3500); }
const mErr = t => { $('#merr').textContent = t; return false; };
const v = id => $('#' + id)?.value ?? '';

function compress(file) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => {
      const s = Math.min(1, 1100 / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(img.src); res(c.toDataURL('image/jpeg', 0.6));
    };
    img.onerror = rej; img.src = URL.createObjectURL(file);
  });
}

