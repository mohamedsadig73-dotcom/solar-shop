'use strict';
/* ===================== المزامنة مع Supabase =====================
   - كل جهاز يعمل محلياً أولاً (IndexedDB)، والمزامنة تتم في الخلفية متى توفر الإنترنت.
   - الحساب السحابي حساب واحد للمحل (بريد + كلمة مرور) يُدخَل مرة واحدة في كل جهاز،
     والموظفون يدخلون برموزهم كالمعتاد.
   - الدفع: كل سجل لم يُزامَن بعد. السحب: كل ما تغيّر في السحابة بعد آخر مؤشر.
   - التعارض: الأحدث (updated_at) يفوز، والحركات المالية والمخزنية سجلات إضافية لا تتعارض. */
const CLOUD_CFG = Object.assign({ url: '', key: '' }, window.SOLAR_CLOUD || {});
const SYNC_SKIP = new Set(['device', 'cloud', 'demo']);   // سجلات meta الخاصة بالجهاز
const cloud = () => byId('meta', 'cloud');
const cloudOn = () => !!(cloud()?.session && cloud()?.shop_id);
const CS = { busy: false, timer: null, status: '', err: '' };

async function saveCloud(ch) { await put('meta', Object.assign({ id: 'cloud' }, cloud() || {}, ch), true); }
const errMsg = async r => { try { const j = await r.json(); return j.msg || j.message || j.error_description || j.error || ('HTTP ' + r.status); } catch (e) { return 'HTTP ' + r.status; } };
const AUTH_AR = { 'Invalid login credentials': 'البريد أو كلمة المرور غير صحيحة', 'Email not confirmed': 'لم يُؤكَّد البريد بعد. افتح رسالة التأكيد في بريدك ثم أعد المحاولة', 'User already registered': 'هذا البريد مسجَّل مسبقاً. استخدم «دخول بحساب موجود»' };

async function authCall(url, key, path, body) {
  const r = await fetch(url.replace(/\/$/, '') + '/auth/v1/' + path, { method: 'POST', headers: { apikey: key, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) { const m = await errMsg(r); throw new Error(AUTH_AR[m] || m); }
  return r.json();
}
const sessOf = j => ({ access_token: j.access_token, refresh_token: j.refresh_token, expires_at: Date.now() + (j.expires_in || 3600) * 1000, email: j.user?.email || '' });
async function token() {
  const c = cloud(); if (!c?.session) throw new Error('غير مرتبط بالسحابة');
  if (c.session.expires_at - Date.now() > 90e3) return c.session.access_token;
  const j = await authCall(c.url, c.key, 'token?grant_type=refresh_token', { refresh_token: c.session.refresh_token });
  await saveCloud({ session: sessOf(j) }); return j.access_token;
}
async function sb(path, opt = {}) {
  const c = cloud(), t = await token();
  const r = await fetch(c.url.replace(/\/$/, '') + path, { ...opt, headers: { apikey: c.key, Authorization: 'Bearer ' + t, ...(opt.body && !(opt.body instanceof Blob) ? { 'Content-Type': 'application/json' } : {}), ...(opt.headers || {}) } });
  if (!r.ok) throw new Error(await errMsg(r));
  const ct = r.headers.get('content-type') || '';
  return r.status === 204 ? null : ct.includes('json') ? r.json() : r.blob();
}
const rpc = (fn, args) => sb('/rest/v1/rpc/' + fn, { method: 'POST', body: JSON.stringify(args) });

/* ---------- ما يحتاج دفعاً ---------- */
function pendingList() {
  const out = [];
  for (const s of STORES) for (const o of D(s)) {
    if (s === 'meta' && SYNC_SKIP.has(o.id)) continue;
    if (!o.synced_at) out.push([s, o]);
  }
  return out;
}
const pendingCount = () => cloudOn() ? memo('pending', () => pendingList().length) : 0;
async function uploadPhoto(o) {
  const c = cloud(), b = await (await fetch(o.photo)).blob(), path = c.shop_id + '/' + o.id + '.jpg';
  await sb('/storage/v1/object/receipts/' + path, { method: 'POST', body: b, headers: { 'Content-Type': 'image/jpeg', 'x-upsert': 'true' } });
  return path;
}
async function pushAll() {
  const c = cloud(), xs = pendingList(); let n = 0;
  for (let i = 0; i < xs.length; i += 300) {
    const batch = xs.slice(i, i + 300), rows = [], stamps = [];
    for (const [s, o] of batch) {
      if (o.photo && String(o.photo).startsWith('data:') && !o.photo_path) { o.photo_path = await uploadPhoto(o); }
      const { synced_at, photo, ...data } = o;
      const ua = o.updated_at || o.created_at || new Date().toISOString();
      rows.push({ shop_id: c.shop_id, store: s, id: String(o.id), data, updated_at: ua, device_id: S.device });
      stamps.push([s, o, ua]);
    }
    await sb('/rest/v1/records?on_conflict=shop_id,store,id', { method: 'POST', body: JSON.stringify(rows), headers: { Prefer: 'resolution=merge-duplicates,return=minimal' } });
    for (const [s, o, ua] of stamps) if ((o.updated_at || o.created_at) === ua || !o.updated_at) { o.synced_at = ua; await put(s, o, true); }
    n += rows.length;
  }
  return n;
}
/* ---------- السحب والدمج ---------- */
async function pullAll() {
  const c = cloud(); let cur = Math.max(0, (c.cursor || 0) - 50), n = 0, top = c.cursor || 0;
  for (;;) {
    const rows = await sb(`/rest/v1/records?select=store,id,data,updated_at,seq&shop_id=eq.${c.shop_id}&seq=gt.${cur}&order=seq.asc&limit=1000`);
    for (const r of rows) {
      top = Math.max(top, r.seq); cur = r.seq;
      if (!STORES.includes(r.store) || (r.store === 'meta' && SYNC_SKIP.has(r.id))) continue;
      if (r.store === 'meta' && r.id === 'reset' && r.data.epoch && r.data.epoch !== cloud().epoch) {
        // المدير صفّر بيانات المحل (بدء التشغيل الفعلي): يُمسح هذا الجهاز ويُعاد السحب من البداية
        await wipeAll(true); await saveCloud({ epoch: r.data.epoch, cursor: 0 }); Sess.clear(); S.user = null; CS.reset = true;
        return pullAll();
      }
      const loc = byId(r.store, r.id);
      if (loc && (loc.updated_at || loc.created_at) === r.updated_at) { if (!loc.synced_at) { loc.synced_at = r.updated_at; await put(r.store, loc, true); } continue; }
      if (loc && !loc.synced_at && (loc.updated_at || '') > r.updated_at) continue;   // تعديل محلي أحدث لم يُدفع بعد
      const o = { ...r.data, updated_at: r.updated_at, synced_at: r.updated_at };
      if (loc?.photo && !o.photo) o.photo = loc.photo;
      await put(r.store, o, true); n++;
    }
    if (rows.length < 1000) break;
  }
  await saveCloud({ cursor: top });
  return n;
}
async function syncNow(manual) {
  if (CS.busy || !cloudOn()) return;
  if (!navigator.onLine) { CS.status = 'offline'; paintSync(); return; }
  CS.busy = true; CS.status = 'syncing'; paintSync();
  try {
    const pushed = await pushAll(), pulled = await pullAll();
    await saveCloud({ last_sync: new Date().toISOString(), last_error: '' });
    CS.status = 'ok'; CS.err = '';
    if (CS.reset) { CS.reset = false; App.close(); D('users').length ? renderLogin() : renderWaiting(); note('صفّر المدير بيانات المحل لبدء التشغيل الفعلي'); }
    else if (!S.user && CS.waiting && D('users').length) { CS.waiting = false; renderLogin(); }
    else if (pulled && S.user && !(await Sess.verify())) { /* أُوقف المستخدم أو تغيّر رمزه من جهاز المدير */ }
    else if (pulled && S.user && $('#modal').classList.contains('hidden')) render();
    if (manual) note(`تمت المزامنة · أُرسل ${pushed} · وصل ${pulled}`);
  } catch (e) {
    CS.status = 'error'; CS.err = e.message; await saveCloud({ last_error: e.message });
    if (manual) note('تعذّرت المزامنة: ' + e.message);
  } finally { CS.busy = false; paintSync(); }
}
function scheduleSync(ms = 4000) { if (!cloudOn()) return; clearTimeout(CS.timer); CS.timer = setTimeout(() => syncNow(), ms); }
function syncPill() {
  if (!cloudOn()) return '';
  const p = pendingCount(), st = !navigator.onLine ? 'offline' : CS.status;
  const [t, cls] = st === 'syncing' ? ['مزامنة…', ''] : st === 'offline' ? [p ? `بدون إنترنت · ${p}` : 'بدون إنترنت', 'warn'] : st === 'error' ? ['تعذّرت المزامنة', 'warn'] : p ? [`بانتظار ${p}`, ''] : ['متزامن', 'ok'];
  return `<button class="pill sync ${cls}" id="syncp" onclick="App.syncNow()" aria-label="المزامنة">${icon('cloud')}${t}</button>`;
}
function paintSync() { const el = $('#syncp'); if (el) el.outerHTML = syncPill(); }

/* ---------- الربط ---------- */
function cloudSheetHTML() {
  const c = cloud();
  if (cloudOn()) {
    const p = pendingCount();
    return `<div class="card"><div class="kv"><span>الحساب</span><b>${esc(c.session.email || c.email || '')}</b></div>
      <div class="kv"><span>رمز هذا الجهاز</span><b>${esc(devLetter())}</b></div>
      <div class="kv"><span>آخر مزامنة</span><b>${c.last_sync ? dayLabel(dstr(new Date(c.last_sync))) + ' ' + new Date(c.last_sync).toTimeString().slice(0, 5) : '—'}</b></div>
      <div class="kv"><span>بانتظار الإرسال</span><b>${p}</b></div>
      ${c.last_error ? `<div class="kv"><span>آخر خطأ</span><b class="neg">${esc(c.last_error)}</b></div>` : ''}</div>
      <button class="btn pri" style="width:100%;min-height:48px" onclick="App.syncNow(true)">${icon('cloud')} مزامنة الآن</button>
      <p class="muted">المزامنة تعمل تلقائياً كل دقيقة وبعد كل عملية متى توفر الإنترنت. بدون إنترنت يستمر العمل عادياً، وتُرسل العمليات عند عودة الشبكة.</p>
      <button class="btn bad" style="width:100%;margin-top:6px" onclick="App.cloudOut()">فصل هذا الجهاز عن السحابة</button>
      ${isMgr() ? `${sect('بدء التشغيل الفعلي')}<p class="muted">يمسح كل بيانات المحل من السحابة ومن كل الأجهزة (مثل البيانات التجريبية)، ثم تبدأ بإعداد المحل الحقيقي. لا يمكن التراجع عنه.</p>
      <button class="btn bad" style="width:100%" onclick="App.cloudReset()">مسح بيانات المحل والبدء من جديد</button>` : ''}`;
  }
  return cloudForm(false);
}
function cloudForm(join) {
  const c = cloud() || {}, adv = !CLOUD_CFG.url;
  return `<p class="muted" style="margin-top:0">${join ? 'هذا جهاز جديد لمحل يعمل على النظام: سجّل الدخول بحساب المحل لتنزيل بياناته.' : 'اربط المحل بالسحابة لتتزامن كل الفروع وجوال المدير. حساب واحد للمحل يُدخَل مرة في كل جهاز.'}</p>
    <div class="card"><label style="margin-top:0">بريد حساب المحل</label><input id="cl_e" type="email" autocomplete="username" dir="ltr" value="${esc(c.email || '')}">
    <label>كلمة المرور</label><input id="cl_p" type="password" autocomplete="current-password" dir="ltr" placeholder="8 أحرف على الأقل">
    <details ${adv ? 'open' : ''}><summary class="muted" style="margin-top:10px">إعدادات الخادم</summary>
      <label>رابط Supabase</label><input id="cl_u" dir="ltr" value="${esc(c.url || CLOUD_CFG.url)}" placeholder="https://xxxx.supabase.co">
      <label>المفتاح العام (anon / publishable)</label><input id="cl_k" dir="ltr" value="${esc(c.key || CLOUD_CFG.key)}"></details></div>
    <div class="err center" id="cl_err"></div>
    <button class="btn pri" style="width:100%;min-height:48px" onclick="App.cloudIn(${join ? "'join'" : "'in'"})">${join ? 'دخول وتنزيل بيانات المحل' : 'دخول بحساب موجود'}</button>
    ${join ? '' : `<button class="btn" style="width:100%;margin-top:8px;min-height:48px" onclick="App.cloudIn('up')">إنشاء حساب جديد للمحل</button>`}`;
}
async function cloudIn(mode) {
  const err = t => { $('#cl_err').textContent = t; };
  const url = v('cl_u').trim().replace(/\/$/, ''), key = v('cl_k').trim(), email = v('cl_e').trim(), pw = v('cl_p');
  if (!/^(https:\/\/|http:\/\/localhost)/.test(url) || !key) return err('أدخل رابط Supabase والمفتاح العام');
  if (!email || pw.length < 8) return err('أدخل البريد وكلمة مرور من 8 أحرف على الأقل');
  if (!navigator.onLine) return err('الربط يحتاج إنترنت');
  err('جارٍ الاتصال…');
  try {
    let j;
    if (mode === 'up') {
      j = await authCall(url, key, 'signup', { email, password: pw });
      if (!j.access_token) { await saveCloud({ url, key, email }); return err('أُنشئ الحساب. افتح رسالة التأكيد في بريد ' + email + ' ثم اضغط «دخول بحساب موجود».'); }
    } else j = await authCall(url, key, 'token?grant_type=password', { email, password: pw });
    await saveCloud({ url, key, email, session: sessOf(j), shop_id: null, cursor: 0 });
    const mem = await sb('/rest/v1/shop_members?select=shop_id&limit=1');
    let shop = mem[0]?.shop_id;
    const hasLocal = D('users').length > 0;
    if (!shop) {
      if (mode === 'join' || !hasLocal) { await saveCloud({ session: null }); return err('هذا الحساب لا يرتبط بمحل بعد. أنشئ المحل أولاً من جهاز المدير.'); }
      shop = await rpc('create_shop', { p_name: byId('meta', 'shop')?.name || '' });
      await saveCloud({ shop_id: shop });
    } else {
      const remote = await sb(`/rest/v1/records?select=id&shop_id=eq.${shop}&store=eq.users&limit=1`);
      if (hasLocal && remote.length) {
        if (!(await ask('في السحابة بيانات لهذا المحل. سيُستبدل كل ما على هذا الجهاز ببيانات السحابة (البيانات التجريبية تُحذف). متابعة؟'))) { await saveCloud({ session: null }); return err(''); }
        await wipeAll(true);
      } else if (hasLocal && !remote.length && !(await ask('المحل في السحابة فارغ. سيُرفع ما على هذا الجهاز إليه. متابعة؟'))) { await saveCloud({ session: null }); return err(''); }
      await saveCloud({ shop_id: shop, cursor: 0 });
    }
    await regDevice();
    err('جارٍ المزامنة الأولى…');
    await syncNow();
    if (CS.status === 'error') return err('تم الربط، لكن تعذّرت المزامنة: ' + CS.err);
    App.close(); note('تم الربط بالسحابة');
    if (S.user) render(); else if (D('users').length) renderLogin(); else renderWaiting();
  } catch (e) { err(e.message); }
}
async function regDevice() {
  const c = cloud(), d = byId('meta', 'device');
  const label = (navigator.userAgent.match(/\(([^)]+)\)/)?.[1] || 'جهاز').slice(0, 60);
  const letter = await rpc('register_device', { p_shop: c.shop_id, p_device: S.device, p_label: label, p_prefer: d?.letter || '' });
  await put('meta', { ...d, letter }, true);
}
async function cloudOut() {
  const p = pendingCount();
  if (!(await ask(p ? `هناك ${p} عملية لم تُرسل للسحابة بعد وستبقى على هذا الجهاز فقط. فصل الجهاز؟` : 'فصل هذا الجهاز عن السحابة؟ تبقى البيانات على الجهاز.'))) return;
  await saveCloud({ session: null, shop_id: null }); App.close(); render(); note('فُصل الجهاز عن السحابة');
}
// صورة إيصال محفوظة في السحابة (على جهاز غير الذي صوّرها)
async function cloudPhoto(path, imgId) {
  try { const b = await sb('/storage/v1/object/authenticated/receipts/' + path); const el = document.getElementById(imgId); if (el) el.src = URL.createObjectURL(b); }
  catch (e) { const el = document.getElementById(imgId); if (el) el.replaceWith(Object.assign(document.createElement('p'), { className: 'muted', textContent: 'الصورة في السحابة، وتظهر عند توفر الإنترنت.' })); }
}
async function cloudReset() {
  if (!isMgr() || !cloudOn()) return;
  if (!navigator.onLine) return note('يحتاج إنترنت');
  const t = await askText('سيُمسح كل شيء: الفواتير والمخزون والخزن والمستخدمون، في السحابة وكل الأجهزة. للتأكيد اكتب: مسح');
  if (t !== 'مسح') return t && note('لم يُمسح شيء');
  try {
    const c = cloud(), epoch = new Date().toISOString();
    await sb(`/rest/v1/records?shop_id=eq.${c.shop_id}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } });
    await sb('/rest/v1/records?on_conflict=shop_id,store,id', { method: 'POST', body: JSON.stringify([{ shop_id: c.shop_id, store: 'meta', id: 'reset', data: { id: 'reset', epoch }, updated_at: epoch, device_id: S.device }]), headers: { Prefer: 'resolution=merge-duplicates,return=minimal' } });
    await wipeAll(true); await saveCloud({ epoch, cursor: 0 }); Sess.clear(); S.user = null; App.close();
    await pullAll(); renderSetup(); note('مُسحت بيانات المحل. ابدأ إعداد المحل الحقيقي.');
  } catch (e) { note('تعذّر المسح: ' + e.message); }
}
function renderWaiting() {
  CS.waiting = true;
  $('#app').innerHTML = `<div class="login center"><div class="logo bmk">${markSVG('color')}</div><h2>بانتظار بيانات المحل</h2>
    <p class="muted">هذا الجهاز مرتبط بالسحابة، والمحل لم يُجهَّز بعد. أكمل إعداد المحل من جهاز المدير، وستظهر البيانات هنا تلقائياً.</p>
    <button class="btn pri" style="width:100%;min-height:48px" onclick="syncNow(true)">${icon('cloud')} تحقق الآن</button></div>`;
}
function startSync() {
  if (CS.loop) return;
  CS.loop = setInterval(() => syncNow(), 60e3);
  addEventListener('online', () => { paintSync(); syncNow(); });
  addEventListener('offline', paintSync);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') syncNow(); });
  syncNow();
}
