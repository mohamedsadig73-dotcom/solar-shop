'use strict';
/* ===================== التقارير ===================== */
function vReports() {
  const f = S.f.rep || (S.f.rep = { from: monthStart(), to: today(), loc: isMgr() ? 'all' : S.loc });
  if (!isMgr()) f.loc = S.loc;
  const inLoc = x => f.loc === 'all' || x.location_id === f.loc;
  const ex = D('expenses').filter(e => e.status !== 'cancelled' && inLoc(e) && e.date >= f.from && e.date <= f.to);
  const tot = ex.reduce((s, e) => s + e.amount_sdg, 0);
  const totU = ex.reduce((s, e) => s + (e.amount_usd || 0), 0);
  const noRate = ex.filter(e => e.amount_usd == null).length;
  const byCat = cats().concat(D('expense_categories').filter(c => c.active === false)).map(c => {
    const xs = ex.filter(e => e.category_id === c.id);
    return { name: c.name, n: xs.length, sdg: xs.reduce((s, e) => s + e.amount_sdg, 0), usd: xs.reduce((s, e) => s + (e.amount_usd || 0), 0) };
  }).filter(x => x.n).sort((a, b) => b.sdg - a.sdg);
  const max = Math.max(1, ...byCat.map(x => x.sdg));
  const mv = D('cash_moves').filter(m => inLoc(m) && m.date >= f.from && m.date <= f.to);
  const draws = mv.filter(m => m.type === 'owner_draw').reduce((s, m) => s + sdgOf(m), 0);
  const diffs = mv.filter(m => m.type === 'closing_diff').reduce((s, m) => s + sdgOf(m), 0);
  const income = mv.filter(m => m.type === 'income').reduce((s, m) => s + sdgOf(m), 0);
  const byLoc = f.loc === 'all' ? locs().map(l => ({ name: l.name, sdg: ex.filter(e => e.location_id === l.id).reduce((s, e) => s + e.amount_sdg, 0) })) : [];
  const locChips = isMgr() ? chipRow([['all', 'كل المواقع']].concat(locs().map(l => [l.id, l.name])), f.loc, k => `App.setF('rep','loc','${k}')`) : '';
  return head('التقارير') + rangeBar('rep') + locChips + `<div style="height:8px"></div>`
    + sect('المبيعات والأرباح') + salesReport(f)
    + sect('المال') + tiles([['المنصرفات', fmt(tot, 'SDG'), isMgr() ? fmt(totU, 'USD') + (noRate ? ' · ' + noRate + ' بلا سعر' : '') : ''],
        ['مقبوضات خارج الفواتير', fmt(income, 'SDG')], ...(isMgr() ? [['مسحوبات المالك', fmt(-draws, 'SDG')]] : []), ['فروقات التقفيل', fmt(diffs, 'SDG'), '', diffs < 0 ? 'neg' : '']])
    + sect('المنصرفات حسب التصنيف') + (byCat.length ? list(byCat.map(x => `<div class="cell noic"><div class="cb"><div class="row"><span class="ct sp">${esc(x.name)}</span><b style="direction:ltr">${fmt(x.sdg, 'SDG')}</b></div>
        <div class="row" style="gap:8px;margin-top:4px"><div style="flex:1;background:var(--fill);border-radius:3px;height:6px"><div class="bar" style="width:${x.sdg / max * 100}%"></div></div><span class="muted" style="min-width:34px;text-align:left">${tot ? Math.round(x.sdg / tot * 100) : 0}%</span></div>
        <div class="cs">${x.n} عملية${isMgr() ? ' · ' + fmt(x.usd, 'USD') : ''}</div></div></div>`)) : emptyState('لا توجد منصرفات في هذه الفترة', 'wallet'))
    + (byLoc.length ? sect('المنصرفات حسب الموقع') + list(byLoc.map(x => cell({ icon: 'pin', tint: 'var(--red)', title: esc(x.name), end: fmt(x.sdg, 'SDG') }))) : '')
    + (isMgr() ? sect('المخزون') : '') + stockReport(f.loc) + payablesReport();
}
function sdgOf(m) {
  const a = byId('cash_accounts', m.account_id);
  if (a?.currency !== 'USD') return m.amount;
  const r = rateFor(m.date); return r ? m.amount * r.rate : 0;
}

/* ===================== الإعدادات ===================== */
function vSettings() {
  if (!isMgr()) return emptyState('للمدير فقط', 'sliders');
  const r = rateFor(today()), st = settings();
  const row = (k, ic, tint, t, end) => cell({ icon: ic, tint, title: t, end, onclick: `App.sset('${k}')` });
  return head('الإعدادات')
    + sect('المحل') + list([row('shop', 'store', 'var(--blue)', 'بيانات المحل والفاتورة', ''), row('rate', 'dollar', 'var(--green)', 'سعر صرف الدولار', r ? n0(r.rate) : 'غير محدد'),
      row('icats', 'tag', 'var(--indigo)', 'تصنيفات الأصناف والتسعير', ''), row('ecats', 'minus', 'var(--orange)', 'تصنيفات المنصرفات', cats().length)])
    + sect('الفريق والمواقع') + list([row('users', 'users', 'var(--teal)', 'المستخدمون والصلاحيات', D('users').filter(u => u.active !== false).length), row('locs', 'pin', 'var(--red)', 'الفروع والمخزن', locs().length)])
    + sect('الجهاز والبيانات') + list([row('cloud', 'cloud', 'var(--blue)', 'الربط بالسحابة', cloudOn() ? (pendingCount() ? 'بانتظار ' + pendingCount() : 'متزامن') : 'غير مرتبط'), row('import', 'list', 'var(--green)', 'الاستيراد من Excel', ''), row('device', 'phone', '#8E8E93', 'هذا الجهاز', devLetter()), row('backup', 'download', 'var(--blue)', 'النسخ الاحتياطي', ''),
      row('audit', 'history', '#8E8E93', 'سجل العمليات', D('audit_log').length), row('demo', 'flask', 'var(--indigo)', 'البيانات التجريبية والمسح', byId('meta', 'demo') ? 'تجريبي' : '')]);
}
function settingsSheet(k) {
  const rk = r => r.date + '|' + (r.updated_at || r.created_at), rates = D('exchange_rates').slice().sort((a, b) => rk(a) < rk(b) ? 1 : -1).slice(0, 15);
  const S_ = {
    shop: ['بيانات المحل والفاتورة', () => salesSettings()],
    rate: ['سعر صرف الدولار', () => `<button class="btn pri" style="width:100%;margin-bottom:12px" onclick="App.rateForm()">تحديث سعر اليوم</button>`
      + (rates.length ? list(rates.map(r => cell({ title: dayLabel(r.date), sub: [r.updated_at || r.created_at ? new Date(r.updated_at || r.created_at).toTimeString().slice(0, 5) : '', esc(userName(r.created_by))].filter(Boolean).join(' · '), end: n0(r.rate) + ' ج' }))) : emptyState('لم يُدخل سعر بعد', 'dollar'))],
    users: ['المستخدمون', () => `<button class="btn pri" style="width:100%;margin-bottom:12px" onclick="App.userForm()">${icon('plus')} مستخدم</button>`
      + list(D('users').map(u => cell({ letter: u.name.trim()[0], tint: u.role === 'manager' ? 'var(--blue)' : 'var(--teal)', title: esc(u.name), sub: u.role === 'manager' ? 'مدير · كل الفروع' : 'موظف · ' + esc(locName(u.location_id)), dim: u.active === false, end: u.active === false ? 'موقوف' : '', onclick: `App.userForm('${u.id}')` })))],
    locs: ['الفروع والمخزن', () => `<button class="btn pri" style="width:100%;margin-bottom:12px" onclick="App.locForm()">${icon('plus')} موقع</button>`
      + list(locs().map(l => cell({ icon: l.type === 'warehouse' ? 'box' : 'store', tint: l.type === 'warehouse' ? '#A2845E' : 'var(--blue)', title: esc(l.name), sub: accs(l.id).map(a => esc(a.name)).join('، '), onclick: `App.locForm('${l.id}')` })))],
    ecats: ['تصنيفات المنصرفات', () => `<button class="btn pri" style="width:100%;margin-bottom:12px" onclick="App.catForm()">${icon('plus')} تصنيف</button>`
      + list(D('expense_categories').slice().sort((a, b) => a.order - b.order).map(c => cell({ title: esc(c.name), sub: c.mgr_only ? 'للمدير فقط' : '', dim: c.active === false, end: c.active === false ? 'موقوف' : 'نشط', endCls: c.active === false ? '' : 'pos', onclick: `App.catForm('${c.id}')` }))) + '<p class="muted center">اضغط على التصنيف لتعديله أو إيقافه أو جعله للمدير فقط.</p>'],
    icats: ['تصنيفات الأصناف والتسعير', () => stockSettings()],
    import: ['الاستيراد من Excel', () => `<div class="card"><p style="margin-top:0">لإدخال بيانات المحل دفعة واحدة عند البدء: الأصناف وأرصدتها في كل موقع، وأرصدة الخزن، والزبائن، والموردين ومستحقاتهم.</p>
      <div class="kv"><span>1</span><b>نزّل القالب، فهو مُعَدّ بتصنيفات المحل ومواقعه</b></div><div class="kv"><span>2</span><b>املأه في Excel أو Google Sheets</b></div><div class="kv"><span>3</span><b>اختره هنا، وراجع نتيجة الفحص، ثم استورد</b></div></div>
      <div class="toolbar"><button class="btn" onclick="App.xlTemplate()">${icon('download')} تنزيل القالب</button>
      <label class="btn pri">${icon('list')} اختيار ملف Excel<input type="file" accept=".xlsx,.xls,.csv" style="display:none" onchange="App.xlRead(this)"></label></div>
      <div id="xlres"></div>`],
    cloud: ['الربط بالسحابة', () => cloudSheetHTML()],
    device: ['هذا الجهاز', () => `<div class="card"><label style="margin-top:0">رمز الجهاز في ترقيم الفواتير</label>
      <select onchange="App.setDev(this.value)">${['A', 'B', 'C', 'D', 'E', 'F'].map(x => `<option ${devLetter() === x ? 'selected' : ''}>${x}</option>`).join('')}</select>
      <p class="muted" style="margin:10px 4px 0">أعطِ كل جهاز في نفس الفرع رمزاً مختلفاً (الموبايل A واللابتوب B مثلاً)، فلا يتكرر رقم فاتورة بين جهازين يعملان بدون إنترنت. الجهاز A وحده يكمل من رقم الدفتر الورقي.</p></div>`],
    backup: ['النسخ الاحتياطي', () => `<div class="card"><p style="margin-top:0">البيانات محفوظة على هذا الجهاز. صدّر نسخة احتياطية بانتظام إلى أن تُفعَّل المزامنة المركزية.</p>
      <div class="toolbar" style="margin:0"><button class="btn pri" onclick="App.exportData()">${icon('download')} تصدير</button>
      <label class="btn" style="margin:0">استيراد<input type="file" accept=".json" style="display:none" onchange="App.importData(this)"></label></div></div>`],
    audit: ['سجل العمليات', () => list(D('audit_log').slice().sort((a, b) => a.created_at < b.created_at ? 1 : -1).slice(0, 40).map(x => cell({ title: esc(x.action), sub: esc(x.store) + ' · ' + esc(userName(x.created_by)), end: tm(x.created_at), endSub: x.created_at.slice(5, 10) })))],
    demo: ['البيانات التجريبية والمسح', () => `${byId('meta', 'demo') ? '<div class="banner"><div class="sp">النظام يعمل الآن على بيانات تجريبية. امسحها قبل إدخال بيانات المحل الحقيقية.</div></div>' : ''}
      <div class="card"><p style="margin-top:0">شهر كامل من العمل في ثلاثة فروع ومخزن، بفواتير ومشتريات وتحويلات ومنصرفات وتقفيل يومي.</p>
      <div class="toolbar" style="margin:0"><button class="btn" onclick="App.close();App.demo(true)">${icon('flask')} تحميل التجريبية</button><button class="btn bad" onclick="App.close();App.wipe()">مسح كل البيانات</button></div></div>`]
  };
  const [t, fn] = S_[k]; S.sheet = k; modal(t, fn());
}
function rateForm() {
  if (!isMgr()) return;
  const r = rateFor(today());
  modal('سعر صرف الدولار', `<label>التاريخ</label><input id="r_d" type="date" value="${today()}" max="${today()}">
    <label>سعر الدولار بالجنيه</label><input id="r_r" inputmode="decimal" value="${r?.rate || ''}">
    <p class="muted">حدّثه كلما تغيّر السوق، ولو أكثر من مرة في اليوم. الفواتير والمنصرفات السابقة تحتفظ بسعرها، والأسعار الجديدة تُحسب بآخر سعر.</p>${rateHistoryHTML()}`,
  async () => {
    const x = num(v('r_r')), d = v('r_d');
    if (!(x > 0)) return mErr('اكتب سعراً صحيحاً');
    await add('exchange_rates', { date: d, rate: x }); return true;
  });
}
function userForm(id) {
  const u = id ? byId('users', id) : null;
  modal(u ? 'تعديل مستخدم' : 'مستخدم جديد', `
    <label>الاسم</label><input id="u_n" value="${esc(u?.name || '')}">
    <div class="f2"><div><label>الدور</label><select id="u_r"><option value="employee">موظف</option><option value="manager" ${u?.role === 'manager' ? 'selected' : ''}>مدير</option></select></div>
    <div><label>الفرع</label><select id="u_l"><option value="">كل الفروع (للمدير)</option>${locs().map(l => `<option value="${l.id}" ${u?.location_id === l.id ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}</select></div></div>
    <label>${u ? 'رمز جديد (اتركه فارغاً لعدم التغيير)' : 'رمز الدخول'}</label><input id="u_p" type="password" inputmode="numeric" autocomplete="new-password">
    <p class="muted" style="margin:6px 4px 0">المدير ${PIN_MIN.manager} أرقام على الأقل، والموظف ${PIN_MIN.employee}. بلا أرقام متكررة أو متسلسلة.</p>
    ${u && u.id !== S.user.id ? `<label><input type="checkbox" id="u_a" style="width:auto" ${u.active === false ? '' : 'checked'}> نشط</label>` : ''}`,
  async () => {
    const n = v('u_n').trim(), role = v('u_r'), loc = v('u_l') || null, p = v('u_p');
    if (!n) return mErr('اكتب الاسم');
    if (role === 'employee' && !loc) return mErr('الموظف يجب أن يُربط بفرع');
    if (!u && !p) return mErr('اكتب رمز الدخول');
    if (u && !p && role === 'manager' && u.role !== 'manager') return mErr(`عند الترقية إلى مدير اكتب رمزاً جديداً من ${PIN_MIN.manager} أرقام`);
    if (p) { const pp = pinProblem(p, role); if (pp) return mErr(pp); }
    const data = { name: n, role, location_id: loc };
    if (p) { data.pin = await hashPin(p); if (u) Lockout.clear(u.id); }
    if (u) {
      if (u.id === S.user.id && role !== 'manager') return mErr('لا يمكنك إزالة صلاحية المدير عن نفسك');
      if ($('#u_a')) data.active = $('#u_a').checked;
      await upd('users', u, data);
      if (p) await demoPinNote(u.id, p);
      if (u.id === S.user.id && data.pin) await Sess.rekey(u);   // المدير غيّر رمزه بنفسه: تبقى جلسته
    } else { const nu = await add('users', { ...data, active: true }); await demoPinNote(nu.id, p); }
    return true;
  });
}
function locForm(id) {
  const l = id ? byId('locations', id) : null;
  modal(l ? 'تعديل موقع' : 'موقع جديد', `<label>الاسم</label><input id="o_n" value="${esc(l?.name || '')}">
    ${l ? '' : `<label>النوع</label><select id="o_t"><option value="branch">فرع (كاش، بنكك، فوري، تحويلات خارجية)</option><option value="warehouse">مخزن (كاش فقط)</option></select>`}`,
  async () => {
    const n = v('o_n').trim(); if (!n) return mErr('اكتب الاسم');
    if (l) await upd('locations', l, { name: n });
    else { const nl = await add('locations', { name: n, type: v('o_t'), order: locs().length, active: true }); await createAccounts(nl); }
    return true;
  });
}
function catForm(id) {
  const c = id ? byId('expense_categories', id) : null, fixed = c && MGR_CATS.includes(c.name);
  modal(c ? 'تصنيف: ' + c.name : 'تصنيف منصرفات جديد', `<label>الاسم</label><input id="k_n" value="${esc(c?.name || '')}" ${fixed ? 'disabled' : ''}>
    <label class="row" style="gap:10px;margin-top:14px"><input type="checkbox" id="k_m" style="width:auto" ${c?.mgr_only ? 'checked' : ''} ${fixed ? 'disabled' : ''}><span class="sp">للمدير فقط <span class="muted">(لا يظهر للموظف عند تسجيل مصروف)</span></span></label>
    ${fixed ? '<p class="muted">الرواتب ونسب المهندسين يصرفها المدير وحده دائماً.</p>' : ''}
    ${c ? `<label class="row" style="gap:10px;margin-top:10px"><input type="checkbox" id="k_a" style="width:auto" ${c.active !== false ? 'checked' : ''}><span class="sp">نشط</span></label>` : ''}`,
  async () => {
    const n = fixed ? c.name : v('k_n').trim(); if (!n) return mErr('اكتب الاسم');
    if (D('expense_categories').some(x => x.name === n && x.id !== id)) return mErr('الاسم موجود');
    const data = { name: n, mgr_only: fixed ? true : $('#k_m').checked };
    if (c) { data.active = $('#k_a').checked; await upd('expense_categories', c, data); }
    else await add('expense_categories', { ...data, order: D('expense_categories').length, active: true });
    setTimeout(() => settingsSheet('ecats'), 0); return true;
  });
}
function exportData() {
  const blob = new Blob([JSON.stringify({ app: 'solar-shop', version: 1, exported_at: new Date().toISOString(), data: S.d })], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'solar-shop-backup-' + today() + '.json'; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
async function toggleCat(id) { const c = byId('expense_categories', id); await upd('expense_categories', c, { active: c.active === false }); settingsSheet('ecats'); }
async function importData(inp) {
  const file = inp.files[0]; if (!file) return;
  try {
    const j = JSON.parse(await file.text());
    if (j.app !== 'solar-shop' || !j.data) throw 0;
    if (!(await ask('سيتم استبدال كل البيانات الحالية على هذا الجهاز بالنسخة المستوردة. متابعة؟'))) return;
    for (const s of STORES) { if (!S.mem) await idbClear(s); S.d[s] = []; for (const o of (j.data[s] || [])) await put(s, o); }
    S.d.meta = D('meta'); if (!byId('meta', 'device')) await put('meta', { id: 'device', value: S.device });
    note('تم الاستيراد. سجّل الدخول من جديد.'); Sess.clear(); S.user = null; renderLogin();
  } catch (e) { note('الملف غير صالح'); }
}

