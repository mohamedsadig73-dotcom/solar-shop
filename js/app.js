'use strict';
/* ===================== الإعداد الأول والدخول ===================== */
function renderSetup() {
  $('#app').innerHTML = `<div class="login">
    <div class="logo bmk">${markSVG('color')}</div><h2 class="center" style="margin-bottom:4px">مرحباً بك</h2>
    <p class="center muted" style="margin:0 0 18px">إعداد النظام لأول مرة</p>
    <div class="card">
      <label style="margin-top:0">اسم المحل</label><input id="s_shop" placeholder="مثلاً: زهرة المدائن للطاقة الشمسية">
      <label>اسم المدير</label><input id="s_name">
      <div class="f2"><div><label>رمز الدخول</label><input id="s_pin" type="password" inputmode="numeric" placeholder="6 أرقام أو أكثر"></div>
      <div><label>تأكيد الرمز</label><input id="s_pin2" type="password" inputmode="numeric"></div></div>
    </div>
    <div class="card">
      <label style="margin-top:0">الفروع والمخزن</label>
      <div class="f2"><input id="s_l1" value="الفرع 1"><input id="s_l2" value="الفرع 2"></div>
      <div class="f2" style="margin-top:8px"><input id="s_l3" value="الفرع 3"><input id="s_l4" value="المخزن"></div>
      <p class="muted" style="margin:8px 4px 0">آخر خانة تُعامل كمخزن بخزنة كاش فقط.</p>
      <label>سعر صرف الدولار اليوم بالجنيه</label><input id="s_rate" inputmode="decimal" placeholder="اختياري">
    </div>
    <div class="err center" id="serr"></div>
    <button class="btn pri" style="width:100%;min-height:50px;font-size:16px" onclick="App.setup()">ابدأ</button>
    <button class="btn" style="width:100%;margin-top:10px;min-height:50px" onclick="App.demo()">جرّب ببيانات تجريبية لشهر كامل</button>
    <button class="btn" style="width:100%;margin-top:10px;min-height:50px" onclick="App.cloudJoin()">${icon('cloud')} جهاز جديد لمحل موجود؟ اربطه بالسحابة</button></div>`;
}
async function doSetup() {
  const shop = v('s_shop').trim(), name = v('s_name').trim(), pin = v('s_pin'), pin2 = v('s_pin2');
  const err = t => { $('#serr').textContent = t; };
  if (!shop || !name) return err('اكتب اسم المحل واسم المدير');
  const pp = pinProblem(pin, 'manager'); if (pp) return err(pp);
  if (pin !== pin2) return err('الرمزان غير متطابقين');
  const names = ['s_l1', 's_l2', 's_l3', 's_l4'].map(v).map(s => s.trim()).filter(Boolean);
  if (!names.length) return err('أضف فرعاً واحداً على الأقل');
  await put('meta', { id: 'shop', name: shop });
  const mgr = await add('users', { name, role: 'manager', location_id: null, pin: await hashPin(pin), active: true });
  S.user = mgr;
  for (let i = 0; i < names.length; i++) {
    const wh = i === names.length - 1 && names.length > 1;
    const l = await add('locations', { name: names[i], type: wh ? 'warehouse' : 'branch', order: i, active: true });
    await createAccounts(l);
  }
  for (let i = 0; i < SEED_CATS.length; i++) await add('expense_categories', { name: SEED_CATS[i], order: i, active: true });
  await seedItemCats();
  const r = num(v('s_rate'));
  if (r > 0) await add('exchange_rates', { date: today(), rate: r });
  S.loc = locs()[0].id; S.view = 'home'; S.sub = {};
  await Sess.start(mgr); render();
}
async function createAccounts(l) {
  // خزن الفرع: كاش وفوري (المخزن كاش فقط). بنكك والخارجية حسابان مشتركان للمدير (ensureShared)
  const ms = l.type === 'warehouse' ? METHODS.filter(m => m.k === 'cash') : METHODS.filter(m => m.k === 'cash' || m.k === 'fawry');
  await ensureShared();
  for (let i = 0; i < ms.length; i++)
    await add('cash_accounts', { location_id: l.id, method: ms[i].k, name: ms[i].n, currency: ms[i].c, order: i, active: true });
}
function renderLogin() {
  const us = D('users').filter(u => u.active !== false);
  $('#app').innerHTML = `<div class="login">
    <div class="logo bmk">${brandMarkHTML('color')}</div>
    <h2 class="center" style="margin-bottom:4px">${esc(byId('meta', 'shop')?.name || '')}</h2>
    <p class="center muted" style="margin:0 0 18px">سجّل الدخول للمتابعة</p>
    <div class="card">
      <label style="margin-top:0">المستخدم</label><select id="l_u">${us.map(u => `<option value="${u.id}">${esc(u.name)} — ${u.role === 'manager' ? 'مدير' : 'موظف · ' + esc(locName(u.location_id))}</option>`).join('')}</select>
      <label>رمز الدخول</label><input id="l_p" type="password" inputmode="numeric" autocomplete="current-password" onkeydown="if(event.key==='Enter')App.login()">
    </div>
    <div class="err center" id="lerr"></div>
    <button class="btn pri" id="l_btn" style="width:100%;min-height:50px;font-size:16px" onclick="App.login()">دخول</button>
    ${demoHint()}</div>`;
  setTimeout(() => $('#l_p')?.focus(), 50);
}
let LOGIN_BUSY = false;
async function doLogin() {
  if (LOGIN_BUSY) return;
  const err = t => { $('#lerr').textContent = t; };
  let u = byId('users', v('l_u'));
  const pin = v('l_p');
  if (!u || u.active === false) return err('هذا المستخدم غير متاح');
  if (!pin) return err('اكتب رمز الدخول');
  // البيانات التجريبية لا تُقفل: الهدف التجربة، ورموزها معروضة على الشاشة
  if (byId('meta', 'demo')) Lockout.clear(u.id);
  const w = Lockout.wait(u.id);
  if (w) return err(`محاولات خاطئة كثيرة. حاول بعد ${mins(w)}`);
  LOGIN_BUSY = true;
  const btn = $('#l_btn'); if (btn) { btn.disabled = true; btn.textContent = 'جارٍ التحقق…'; }
  try {
    if (!(await checkPin(pin, u.pin))) {
      const r = Lockout.fail(u.id);
      $('#l_p').value = ''; $('#l_p').focus();
      return err(r.wait ? `محاولات خاطئة كثيرة. أُقفل الدخول لهذا المستخدم ${mins(r.wait)}`
        : r.left <= 2 ? `الرمز غير صحيح · تبقّت ${r.left === 1 ? 'محاولة واحدة' : 'محاولتان'} قبل القفل` : 'الرمز غير صحيح');
    }
    Lockout.clear(u.id);
    // ترقية بصمة الرمز القديمة بصمت إلى الصيغة الجديدة
    if (pinIsLegacy(u.pin)) { await upd('users', u, { pin: await hashPin(pin) }, 'pin_upgrade'); u = byId('users', u.id); }
    S.user = u;
    S.loc = u.location_id || locs()[0]?.id;
    S.view = 'home'; S.sub = {};
    // مدير برمز أقصر من الحد الجديد: يُطلب منه رمز جديد قبل المتابعة
    if (u.role === 'manager' && pinProblem(pin, 'manager')) return renderPinUpgrade(u);
    await Sess.start(u);
    render();
  } finally {
    LOGIN_BUSY = false;
    if (btn && document.body.contains(btn)) { btn.disabled = false; btn.textContent = 'دخول'; }
  }
}
// شاشة إلزامية لتحديث رمز المدير الضعيف (لا يمكن تجاوزها إلا بتسجيل الخروج)
/* ---------- رموز البيانات التجريبية (تُعرض على شاشة الدخول للتجربة فقط) ---------- */
// في وضع التجربة يُحفظ كل رمز يغيّره المستخدم ليظهر في التلميح؛ بيانات المحل الحقيقية لا تُحفظ رموزها أبداً
async function demoPinNote(uid, pin) {
  const m = byId('meta', 'demo'); if (!m || !pin) return;
  await put('meta', { ...m, pins: { ...(m.pins || {}), [uid]: pin } });
}
function demoPinOf(u) {
  const m = byId('meta', 'demo'); if (!m) return null;
  if (m.pins?.[u.id]) return m.pins[u.id];
  if (u.role === 'manager') return m.mgr_pin || (pinIsLegacy(u.pin) ? '1234' : null);
  return m.emp_pin || '1111';
}
function demoHint() {
  if (!byId('meta', 'demo')) return '';
  const us = D('users').filter(u => u.active !== false).sort((a, b) => (a.role === 'manager' ? 0 : 1) - (b.role === 'manager' ? 0 : 1));
  const mgr = us.find(u => u.role === 'manager'), mp = mgr && demoPinOf(mgr);
  const emps = us.filter(u => u.role !== 'manager'), ep = [...new Set(emps.map(demoPinOf))];
  return `<div class="card center" style="margin-top:16px;font-size:14px"><b>بيانات تجريبية</b><br>
    ${mgr ? `المدير ${esc(mgr.name)}: ${mp ? `<b class="ltr" style="direction:ltr;unicode-bidi:isolate">${esc(mp)}</b>` : 'الرمز الجديد الذي اخترته عند تحديث رمز المدير'}` : ''}
    ${emps.length ? `<br>الموظفون: <b style="direction:ltr;unicode-bidi:isolate">${ep.length === 1 ? esc(ep[0]) : emps.map(u => esc(u.name) + ' ' + esc(demoPinOf(u))).join('، ')}</b>` : ''}
    ${mgr && !mp ? `<br><button class="btn" style="margin-top:8px" onclick="App.demoPinReset()">نسيته؟ أعد رمز المدير إلى 246810</button>` : ''}</div>`;
}
async function demoPinReset() {
  if (!byId('meta', 'demo')) return;
  const mgr = D('users').find(u => u.role === 'manager' && u.active !== false); if (!mgr) return;
  await upd('users', mgr, { pin: await hashPin('246810') }, 'demo_pin_reset'); Lockout.clear(mgr.id);
  await demoPinNote(mgr.id, '246810'); renderLogin(); note('رمز المدير التجريبي الآن 246810');
}
function renderPinUpgrade(u) {
  $('#app').innerHTML = `<div class="login">
    <div class="logo bmk">${markSVG('color')}</div><h2 class="center" style="margin-bottom:4px">حدّث رمز المدير</h2>
    <p class="center muted" style="margin:0 0 18px">حساب المدير يتحكم في الأسعار والخزن وكل الفروع، لذلك يحتاج رمزاً من ${PIN_MIN.manager} أرقام على الأقل.</p>
    <div class="card">
      <label style="margin-top:0">الرمز الجديد</label><input id="pu_1" type="password" inputmode="numeric" autocomplete="new-password">
      <label>تأكيد الرمز</label><input id="pu_2" type="password" inputmode="numeric" autocomplete="new-password" onkeydown="if(event.key==='Enter')App.pinUpgrade()">
      <div class="err" id="puerr"></div></div>
    <button class="btn pri" id="pu_btn" style="width:100%;min-height:50px;font-size:16px" onclick="App.pinUpgrade()">حفظ والمتابعة</button>
    <button class="btn" style="width:100%;margin-top:10px;min-height:50px" onclick="App.logout()">تسجيل الخروج</button></div>`;
  setTimeout(() => $('#pu_1')?.focus(), 50);
}
async function doPinUpgrade() {
  const a = v('pu_1'), b = v('pu_2'), err = t => { $('#puerr').textContent = t; };
  const pp = pinProblem(a, 'manager'); if (pp) return err(pp);
  if (a !== b) return err('الرمزان غير متطابقين');
  $('#pu_btn').disabled = true;
  await upd('users', S.user, { pin: await hashPin(a) }, 'pin_change');
  await demoPinNote(S.user.id, a);
  S.user = byId('users', S.user.id);
  await Sess.start(S.user);
  render(); note('تم تحديث رمز المدير');
}

/* ===================== الإطار ===================== */
const NAV = [['home', 'home', 'الرئيسية'], ['sales', 'receipt', 'المبيعات'], ['stock', 'box', 'المخزون'], ['money', 'wallet', 'المال'], ['reports', 'chart', 'التقارير'], ['settings', 'sliders', 'الإعدادات']];
const MONEY = ['expenses', 'treasury', 'closing'];
function vMoney() {
  const sub = S.sub.money || (S.sub.money = 'expenses');
  const pend = pendingDays(S.loc).length;
  return '<h2>المال</h2>' + seg('money', [['expenses', 'المنصرفات'], ['treasury', 'الخزن'], ['closing', 'التقفيل', pend || '']]) + { expenses: vExpenses, treasury: vTreasury, closing: vClosing }[sub]();
}
function render() {
  const r = todayRate();
  const top = `<header class="topbar">
    ${isMgr() ? `<label class="locsel">${icon('pin')}<select aria-label="الموقع" onchange="App.setLoc(this.value)">${locs().map(l => `<option value="${l.id}" ${l.id === S.loc ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}</select></label>`
      : `<span class="locsel">${icon('pin')}${esc(locName(S.loc))}</span>`}
    <span class="sp"></span>${syncPill()}
    ${r ? `<span class="pill">$1 = ${n0(r.rate)}</span>` : `<button class="pill warn" style="border:0;cursor:pointer" onclick="${isMgr() ? 'App.rateForm()' : ''}">بلا سعر صرف</button>`}
    <button class="avatar" onclick="App.me()" aria-label="الحساب">${esc((S.user.name.trim()[0] || '؟'))}</button></header>`;
  const banner = S.mem ? `<div class="banner bad">التخزين المحلي غير متاح في هذا المتصفح. البيانات لن تُحفظ بعد إغلاق الصفحة.</div>` : '';
  const nav = `<nav class="tabbar"><div class="brand"><i class="bmk">${brandMarkHTML('color')}</i>${esc(brandParts().name)}</div>${NAV.filter(n => n[0] !== 'settings' || isMgr()).map(n => `<button class="${S.view === n[0] ? 'on' : ''}" onclick="App.go('${n[0]}')">${icon(n[1])}${n[2]}</button>`).join('')}</nav>`;
  $('#app').innerHTML = top + `<main>${banner}${VIEWS[S.view]()}</main>` + nav;
  Sess.save();
}
function meSheet() {
  const u = S.user;
  modal('الحساب', `<div class="card" style="display:flex;gap:12px;align-items:center">
      <div class="avatar" style="width:52px;height:52px;font-size:22px">${esc(u.name.trim()[0] || '؟')}</div>
      <div class="sp"><b style="font-size:17px">${esc(u.name)}</b><div class="muted">${u.role === 'manager' ? 'مدير · كل الفروع' : 'موظف · ' + esc(locName(u.location_id))}</div></div></div>
    <div class="card">
      <div class="lrow"><span class="sp">المحل</span><span class="muted">${esc(byId('meta', 'shop')?.name || '')}</span></div>
      <div class="lrow"><span class="sp">رمز هذا الجهاز في الترقيم</span><b>${esc(devLetter())}</b></div>
      <div class="lrow"><span class="sp">سجلات لم تُرفع للنسخة المركزية</span><b>${unsynced()}</b></div>
      <div class="lrow"><span class="sp">المظهر</span><span class="muted">يتبع إعداد الجهاز (فاتح / داكن)</span></div></div>
    <button class="btn bad" style="width:100%;min-height:48px" onclick="App.close();App.logout()">${icon('logout')} تسجيل الخروج</button>`);
}

/* ===================== التوجيه ===================== */
const VIEWS = { home: vHome, sales: vSales, stock: vStock, money: vMoney, reports: vReports, settings: vSettings };
window.App = {
  setup: doSetup, login: doLogin, pinUpgrade: doPinUpgrade, me: meSheet,
  range(k, p) { [S.f[k].from, S.f[k].to] = rangeOf(p); render(); }, rangeCustom,
  sset: settingsSheet, transferView, expenseView,
  xlTemplate, xlRead, xlApply, demoPinReset, bulkPriceForm,
  bpSet(k, x) { S.bp[k] = x; if (k === 'cat') { S.bp.brand = ''; $('#bp_b').innerHTML = bpBrands(); } $('#bp_prev').innerHTML = bpPreview(); },
  engForm, engView, engPay,
  sEng(x) { if (x === '__new') return engQuickAdd(); S.sale.engineer_id = x; refreshSale(); },
  shortRes, rvCalc,
  returnForm, retCalc, warrantyForm, claimView, claimSet, calc: calcOpen,
  cSet(i, k, x) { S.calc.rows[i][k] = x; $('#cres').innerHTML = calcResult(); },
  cDel(i) { S.calc.rows.splice(i, 1); $('#calc').innerHTML = calcBody(); },
  cAdd(x) { if (x === '') return; S.calc.rows.push(x === 'custom' ? ['جهاز آخر', 100, 4, 1] : [APPL[x][0], APPL[x][1], APPL[x][2], 1]); $('#calc').innerHTML = calcBody(); },
  cOpt(k, x) { S.calc[k] = x; $('#cres').innerHTML = calcResult(); },
  calcToQuote() { const r = calcSize(); if (!r.lines.length) return note('أضف الأجهزة أولاً'); App.close(); saleForm('quote', { lines: r.lines.map(([i, q]) => ({ item_id: i.id, qty: q })) }); },
  syncNow(m) { if (!cloudOn()) return App.sset('cloud'); if (m === true || !$('#modal').classList.contains('hidden')) return syncNow(true).then(() => { if (!$('#modal').classList.contains('hidden') && $('#sheet h3')?.textContent === 'الربط بالسحابة') App.sset('cloud'); }); App.sset('cloud'); },
  cloudIn, cloudOut, cloudReset, cloudJoin() { modal('ربط جهاز جديد', cloudForm(true)); },
  async setDev(x) { if (cloudOn()) return note('رمز الجهاز تحدده السحابة تلقائياً'); const d = byId('meta', 'device'); await put('meta', { ...d, letter: x }); note('رمز الجهاز: ' + x); render(); },
  async demo(confirmFirst) {
    if (confirmFirst && !(await ask('سيتم مسح كل البيانات الحالية واستبدالها ببيانات تجريبية. متابعة؟'))) return;
    $('#app').innerHTML = `<div class="login center"><div class="logo bmk">${markSVG('color')}</div><h2>جارٍ إنشاء بيانات شهر كامل…</h2><p class="muted">ثوانٍ قليلة</p></div>`;
    try { await seedDemo(); await Sess.start(S.user); render(); note('تم تحميل البيانات التجريبية'); } catch (e) { $('#app').innerHTML = '<div class="login card"><div class="err">تعذّر إنشاء البيانات: ' + esc(e.message) + '</div></div>'; }
  },
  async wipe() {
    if (!(await ask('سيتم مسح كل البيانات على هذا الجهاز نهائياً، وتبدأ من شاشة الإعداد. متابعة؟'))) return;
    await wipeAll(); Sess.clear(); S.user = null; S.sub = {}; S.f = {}; renderSetup();
  },
  logout() { Sess.clear(); S.user = null; renderLogin(); },
  go(x) { if (MONEY.includes(x)) { S.sub.money = x; x = 'money'; } S.view = x; render(); window.scrollTo(0, 0); },
  sub(k, x) { S.sub[k] = x; render(); },
  iFilter(k, val) { S.f.items[k] = val; if (k === 'q') $('#ilist').innerHTML = itemList(); else render(); },
  lSet(i, k, val, re) { S.lines[i][k] = val; if (k === 'item_id') { const it = byId('items', val); S.lines[i].unit = it?.unit || ''; } if (re) $('#lines').innerHTML = linesEditor(); },
  lAdd() { S.lines.push({ item_id: '', qty: '', unit: '', cost: '' }); $('#lines').innerHTML = linesEditor(); },
  lDel(i) { S.lines.splice(i, 1); $('#lines').innerHTML = linesEditor(); },
  async setRound(x) { await put('meta', { ...settings(), round: Number(x) }); render(); },
  poForm, poView, poReceive, poCancel, supForm, supView, ppCalc,
  poPay(id) { S.poId = id; poPay(id); },
  saleForm, invoiceView, quoteView, cancelInvoice, cancelQuote, custForm, custView, collectBank,
  sPtype(x) { S.sale.ptype = x; for (const l of S.sale.lines) { const it = byId('items', l.item_id); if (it) l.price = String(defPrice(it, x, l.unit)); } refreshSale('lines'); },
  sSet(k, x, quiet) { S.sale[k] = x; if (!quiet) refreshSale(); },
  sCust(id) {
    S.sale.customer_id = id; const c = byId('customers', id);
    if (c && c.type !== S.sale.ptype) { App.sPtype(c.type); }
    $('#sbody').innerHTML = saleBody();
  },
  async addCustInline() {
    const n = v('nc_n').trim(), ph = v('nc_p').trim(), t = v('nc_t');
    if (!n) return note('اكتب اسم الزبون');
    const dup = ph && customers().find(x => x.phone && x.phone.replace(/\D/g, '') === ph.replace(/\D/g, ''));
    const c = dup || await add('customers', { name: n, phone: ph, type: t, address: '', note: '', active: true });
    if (dup) note('الرقم مسجل مسبقاً باسم ' + dup.name);
    S.sale.newCust = false; App.sCust(c.id);
  },
  slSet(i, k, x, re) {
    const l = S.sale.lines[i]; l[k] = x; const it = byId('items', l.item_id);
    if (k === 'item_id') { l.unit = it?.unit || ''; l.price = it ? String(defPrice(it, S.sale.ptype, l.unit)) : ''; }
    if (k === 'unit' && it) l.price = String(defPrice(it, S.sale.ptype, l.unit));
    if (re) return refreshSale('lines');
    $('#lt_' + i).textContent = fmt((num(l.qty) || 0) * (num(l.price) || 0), 'SDG');
    if (it && $('#la_' + i) && S.sale.kind === 'invoice') { const av = stock(it.id, S.loc), b = toBase(it, num(l.qty) || 0, l.unit || it.unit); $('#la_' + i).innerHTML = b > av ? `<span class="neg">الرصيد هنا ${fmtQty(it, av)} فقط</span>` : 'الرصيد هنا ' + fmtQty(it, av); }
    refreshSale();
  },
  slAdd() { S.sale.lines.push({ item_id: '', qty: '', unit: '', price: '' }); refreshSale('lines'); },
  slDel(i) { S.sale.lines.splice(i, 1); refreshSale('lines'); },
  spSet(i, k, x, re) {
    S.sale.payments[i][k] = x;
    if (re) return ($('#spay').innerHTML = payRows());
    const c = saleCalc(), el = $('#sprem'), ok = Math.abs(c.rem) <= payTol(c.r); el.className = ok ? 'pos' : 'neg';
    el.textContent = ok ? 'مدفوع بالكامل' : (c.rem > 0 ? 'المتبقي ' : 'زيادة ') + fmt(Math.abs(c.rem), 'SDG');
  },
  spAdd() { S.sale.payments.push({ acc: inAccs(S.loc)[0]?.id || '', amount: '', bank: '' }); $('#spay').innerHTML = payRows(); },
  spDel(i) { S.sale.payments.splice(i, 1); $('#spay').innerHTML = payRows(); },
  spFill() {
    const c = saleCalc(), ps = S.sale.payments, last = ps[ps.length - 1];
    const need = c.total - (c.paid - paySDG(last, c.r));
    const usd = last.acc !== 'bank' && byId('cash_accounts', last.acc)?.currency === 'USD';
    last.amount = String(usd ? (c.r ? round(need / c.r, 'USD') : '') : round(need, 'SDG'));
    $('#spay').innerHTML = payRows();
  },
  copyDoc(id, kind) {
    const x = byId(kind === 'invoice' ? 'invoices' : 'quotes', id);
    try { navigator.clipboard.writeText(waText(x, kind)).then(() => note('نُسخ النص'), () => note('تعذّر النسخ')); } catch (e) { note('تعذّر النسخ'); }
  },
  // تُنسخ الفاتورة وحدها إلى حاوية طباعة مستقلة، فتخرج صفحة واحدة بلا تكرار
  printDoc() {
    const d = $('#doc'); if (!d) return;
    let r = $('#printroot'); if (!r) { r = document.createElement('div'); r.id = 'printroot'; document.body.appendChild(r); }
    r.innerHTML = ''; const c = d.cloneNode(true); c.removeAttribute('id'); c.querySelectorAll('.noprint').forEach(x => x.remove()); r.appendChild(c);
    document.body.classList.add('printing');
    const done = () => { document.body.classList.remove('printing'); r.innerHTML = ''; removeEventListener('afterprint', done); };
    addEventListener('afterprint', done);
    try { window.print(); } catch (e) { done(); note('الطباعة غير متاحة هنا'); }
  },
  bankCopy(id) { invoiceView(id, true); },
  async pickLogo(inp) {
    const f = inp.files[0]; if (!f) return;
    const img = new Image(); img.src = URL.createObjectURL(f); await img.decode();
    const sz = 240, c = document.createElement('canvas'); c.width = c.height = sz;
    const k = Math.min(sz / img.width, sz / img.height), w = img.width * k, h = img.height * k;
    c.getContext('2d').drawImage(img, (sz - w) / 2, (sz - h) / 2, w, h); URL.revokeObjectURL(img.src);
    await put('meta', { ...settings(), logo: c.toDataURL('image/png') }); note('تم رفع الشعار'); render();
  },
  async dropLogo() { await put('meta', { ...settings(), logo: '' }); render(); },
  async saveSalesSettings() {
    const d = num(v('ss_d')); if (isNaN(d) || d < 0 || d > 100) return note('نسبة الخصم غير صحيحة');
    const sn = parseInt(v('ss_s')); if (!(sn >= 1)) return note('رقم أول فاتورة غير صحيح');
    if (v('ss_n').trim()) await put('meta', { ...(byId('meta', 'shop') || { id: 'shop' }), name: v('ss_n').trim() });
    await put('meta', { ...settings(), name_en: v('ss_e').trim(), phone: v('ss_p').trim(), start_no: sn, maxDisc: d, address: v('ss_a').trim(), footer: v('ss_f').trim() });
    note('حُفظت الإعدادات'); render();
  },
  itemForm, iPrev, itemView, receiveForm, transferStockForm, receiveTransfer, cancelTransfer, countForm, cnDiff, saveCount, icatForm,
  setLoc(id) { S.loc = id; S.acc = null; render(); },
  setAcc(id) { S.acc = id; render(); },
  setF(k, f, val) { S.f[k][f] = val; render(); },
  close() { $('#modal').classList.add('hidden'); S.msave = null; },
  async save() {
    if (!S.msave) return; const b = $('#msave'); b.disabled = true;
    try { const ok = await S.msave(); if (ok) { App.close(); render(); } }
    catch (e) { mErr('حدث خطأ: ' + e.message); }
    finally { if ($('#msave')) $('#msave').disabled = false; }
  },
  async pickPhoto(inp) { const f = inp.files[0]; if (!f) return; $('#e_ph').textContent = 'جارٍ تجهيز الصورة…'; S.photo = await compress(f); $('#e_ph').innerHTML = `<img src="${S.photo}" style="max-height:120px;margin-top:6px">`; },
  photo(id) { const e = byId('expenses', id); modal('إيصال المصروف', `<img src="${e.photo}">`); },
  expenseForm, cancelExpense, moveForm, transferForm, tCalc,
  openClosing(d) { S.f.cd = d; S.view = 'money'; S.sub.money = 'closing'; render(); }, cDiff, saveClosing,
  rateForm, userForm, locForm, catForm, toggleCat, exportData, importData
};

// تسجيل ملف العمل بدون إنترنت (يعمل على GitHub Pages، ويُتجاهل حيث لا يُسمح به)
try { if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').catch(() => {}); } catch (e) {}
(async function init() {
  try { db = await openDB(); } catch (e) { S.mem = true; }
  try { await loadAll(); } catch (e) { S.mem = true; }
  let dev = byId('meta', 'device');
  if (!dev) { dev = { id: 'device', value: uuid() }; await put('meta', dev); }
  S.device = dev.value;
  if (D('users').length && !D('item_categories').length) await seedItemCats();
  try { await migrateShared(); } catch (e) { console.warn('migrateShared', e); }
  if (!D('users').length) { Sess.clear(); cloudOn() ? renderWaiting() : renderSetup(); }
  else if (await Sess.restore()) render();   // العودة للجلسة والشاشة نفسها بعد إعادة التحميل
  else renderLogin();
  startSync();
})();
