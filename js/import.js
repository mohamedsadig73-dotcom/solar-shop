'use strict';
/* ===================== الاستيراد من Excel ===================== */
// مكتبة SheetJS (Apache 2.0) مضمّنة في js/vendor وتُحمَّل عند الحاجة فقط
function loadXLSX() {
  if (window.XLSX) return Promise.resolve(window.XLSX);
  return new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'js/vendor/xlsx.full.min.js'; s.onload = () => res(window.XLSX); s.onerror = () => rej(new Error('تعذّر تحميل مكتبة Excel')); document.head.appendChild(s); });
}
const XL = { brand: 'الماركة', model: 'الموديل', retail: 'سعر القطاعي $', whole: 'سعر الجملة $', cost: 'التكلفة $', min: 'حد الطلب', stockP: 'رصيد: ' };
const fieldHead = f => f.n + (f.u ? ' (' + f.u + ')' : '') + (f.t === 'opt' ? ' [' + f.o.join('/') + ']' : '');
const sheetName = n => n.replace(/[\\\/\?\*\[\]:]/g, ' ').slice(0, 31);
const ACC_N = { cash: 'كاش', bankak: 'بنكك', fawry: 'فوري', intl: 'تحويلات خارجية' };

async function xlTemplate() {
  const X = await loadXLSX(), wb = X.utils.book_new(), L = locs();
  const guide = [['قالب استيراد بيانات المحل'], [''],
    ['1. لكل تصنيف أصناف ورقة باسمه. اكتب صنفاً في كل سطر: الماركة والموديل والمواصفات والأسعار بالدولار والتكلفة.'],
    ['2. أعمدة «رصيد: …» هي الكمية الموجودة فعلاً اليوم في كل فرع والمخزن. للكوابل بالمتر.'],
    ['3. ورقة الخزن: اكتب الرصيد الموجود اليوم في كل خزنة.'],
    ['4. ورقتا الزبائن والموردين: الموردون مع المبلغ المستحق لهم إن وُجد.'],
    ['5. لا تغيّر أسماء الأوراق ولا عناوين الأعمدة. الأعمدة الفارغة تُترك.'],
    ['6. الصنف الموجود مسبقاً في النظام بنفس الماركة والموديل والمواصفات تُحدَّث أسعاره فقط.'],
    [''], ['المواقع في النظام: ' + L.map(l => l.name).join('، ')]];
  const g = X.utils.aoa_to_sheet(guide); g['!cols'] = [{ wch: 110 }]; X.utils.book_append_sheet(wb, g, 'تعليمات');
  for (const c of icats()) {
    const head = [XL.brand, XL.model, ...(c.fields || []).map(fieldHead), XL.retail, XL.whole, XL.cost, XL.min, ...L.map(l => XL.stockP + l.name + ' (' + c.unit + ')')];
    const rows = items().filter(i => i.category_id === c.id).map(i => [i.brand, i.model, ...(c.fields || []).map(f => i.specs?.[f.k] ?? ''), i.retail_usd ?? '', i.wholesale_usd ?? '', '', i.min_qty || '', ...L.map(() => '')]);
    const ws = X.utils.aoa_to_sheet([head, ...rows]); ws['!cols'] = head.map(h => ({ wch: Math.max(12, h.length + 2) }));
    X.utils.book_append_sheet(wb, ws, sheetName(c.name));
  }
  const acc = [['الموقع', 'الخزنة', 'العملة', 'الرصيد الافتتاحي'], ...D('cash_accounts').filter(a => a.active !== false).map(a => [locName(a.location_id), a.name, a.currency === 'USD' ? 'دولار' : 'جنيه', ''])];
  const wa = X.utils.aoa_to_sheet(acc); wa['!cols'] = [{ wch: 28 }, { wch: 18 }, { wch: 10 }, { wch: 18 }]; X.utils.book_append_sheet(wb, wa, 'الخزن');
  const wc = X.utils.aoa_to_sheet([['الاسم', 'الهاتف', 'النوع [قطاعي/جملة]', 'العنوان', 'ملاحظة']]); wc['!cols'] = [{ wch: 24 }, { wch: 16 }, { wch: 18 }, { wch: 24 }, { wch: 24 }]; X.utils.book_append_sheet(wb, wc, 'الزبائن');
  const wsu = X.utils.aoa_to_sheet([['الاسم', 'الهاتف', 'النوع [محلي/استيراد]', 'العملة [دولار/جنيه]', 'المستحق له', 'ملاحظة']]); wsu['!cols'] = [{ wch: 28 }, { wch: 16 }, { wch: 18 }, { wch: 18 }, { wch: 14 }, { wch: 24 }]; X.utils.book_append_sheet(wb, wsu, 'الموردون');
  wb.Workbook = { Views: [{ RTL: true }] };
  try { X.writeFile(wb, 'قالب-استيراد-' + today() + '.xlsx'); } catch (e) { note('التنزيل غير متاح هنا'); }
}

// قراءة الملف والتحقق منه دون كتابة أي شيء
async function xlRead(inp) {
  const file = inp.files[0]; if (!file) return;
  $('#xlres').innerHTML = '<p class="muted center">جارٍ قراءة الملف…</p>';
  try {
    const X = await loadXLSX(), wb = X.read(await file.arrayBuffer());
    S.xl = xlParse(X, wb); $('#xlres').innerHTML = xlPreview(S.xl);
  } catch (e) { $('#xlres').innerHTML = `<div class="banner bad"><div class="sp">تعذّرت قراءة الملف: ${esc(e.message)}</div></div>`; }
  inp.value = '';
}
function xlParse(X, wb) {
  const P = { items: [], stock: [], cash: [], customers: [], suppliers: [], errors: [], warns: [] };
  const err = (sh, r, m) => P.errors.push({ sh, r, m }), warn = (sh, r, m) => P.warns.push({ sh, r, m });
  const rowsOf = n => wb.Sheets[n] ? X.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: '', raw: true }) : null;
  const numOrNull = (v_, sh, r, lbl) => { if (v_ === '' || v_ == null) return null; const x = num(v_); if (isNaN(x) || x < 0) { err(sh, r, lbl + ' غير صحيح: ' + v_); return null; } return x; };
  const L = locs(), byName = n => L.find(l => l.name.trim() === String(n).trim());
  let found = 0;
  for (const c of icats()) {
    const sh = sheetName(c.name), rows = rowsOf(sh); if (!rows) continue; found++;
    const h = rows[0].map(x => String(x).trim()), col = t => h.findIndex(x => x === t || x.startsWith(t));
    const ib = col(XL.brand), im = col(XL.model);
    if (ib < 0 || im < 0) { err(sh, 1, 'عمودا الماركة والموديل غير موجودين'); continue; }
    const fcols = (c.fields || []).map(f => [f, h.findIndex(x => x.startsWith(f.n))]);
    const scols = h.map((x, i) => [x, i]).filter(([x]) => x.startsWith(XL.stockP)).map(([x, i]) => { const nm = x.slice(XL.stockP.length).replace(/\s*\([^)]*\)\s*$/, ''); const l = byName(nm); if (!l) warn(sh, 1, 'عمود لموقع غير معروف: ' + nm); return [l, i]; }).filter(x => x[0]);
    for (let r = 1; r < rows.length; r++) {
      const row = rows[r], rn = r + 1, brand = String(row[ib] ?? '').trim(), model = String(row[im] ?? '').trim();
      if (!brand && !model) { if (row.some(x => String(x).trim())) err(sh, rn, 'سطر بلا ماركة ولا موديل'); continue; }
      const specs = {};
      for (const [f, i] of fcols) {
        if (i < 0) continue; const raw = String(row[i] ?? '').trim(); if (!raw) continue;
        if (f.t === 'opt') { const o = f.o.find(x => x.toLowerCase() === raw.toLowerCase()); if (!o) { err(sh, rn, `${f.n}: «${raw}» ليست من الخيارات (${f.o.join('/')})`); continue; } specs[f.k] = o; }
        else { const x = num(raw); specs[f.k] = isNaN(x) ? raw : x; }
      }
      const retail = numOrNull(row[col(XL.retail)], sh, rn, 'سعر القطاعي'), whole = numOrNull(row[col(XL.whole)], sh, rn, 'سعر الجملة');
      const cost = numOrNull(row[col(XL.cost)], sh, rn, 'التكلفة'), min = numOrNull(row[col(XL.min)], sh, rn, 'حد الطلب');
      if (retail && whole && whole > retail) err(sh, rn, 'سعر الجملة أعلى من القطاعي');
      const key = c.id + '|' + brand.toLowerCase() + '|' + model.toLowerCase() + '|' + JSON.stringify(specs);
      if (P.items.some(x => x.key === key)) { err(sh, rn, 'الصنف مكرر في الملف'); continue; }
      const ex = items().find(i => i.category_id === c.id && (i.brand || '').toLowerCase() === brand.toLowerCase() && (i.model || '').toLowerCase() === model.toLowerCase() && JSON.stringify(i.specs || {}) === JSON.stringify(specs));
      P.items.push({ key, cat: c, brand, model, specs, retail, whole, min, existing: ex || null, sh, rn });
      for (const [l, i] of scols) {
        const q = numOrNull(row[i], sh, rn, 'رصيد ' + l.name); if (!q) continue;
        if (ex && D('stock_moves').some(m => m.item_id === ex.id && m.location_id === l.id)) { warn(sh, rn, `«${brand} ${model}» له حركات سابقة في ${l.name}، فلن يُضاف رصيد افتتاحي`); continue; }
        if (!cost && !ex) warn(sh, rn, `«${brand} ${model}» بلا تكلفة، فلن يُحسب ربحه حتى تُسجَّل تكلفته`);
        P.stock.push({ key, loc: l, qty: q, cost });
      }
    }
  }
  if (!found && !wb.Sheets['الخزن'] && !wb.Sheets['الزبائن']) err('الملف', 0, 'لم أجد أوراق القالب. استخدم القالب المُنزَّل من النظام.');
  const ra = rowsOf('الخزن');
  if (ra) for (let r = 1; r < ra.length; r++) {
    const [ln, an, , bv] = ra[r]; if (!String(ln).trim() && !String(an).trim()) continue;
    const l = String(ln).trim() === HQ_NAME ? { id: HQ, name: HQ_NAME } : byName(ln); if (!l) { err('الخزن', r + 1, 'موقع غير معروف: ' + ln); continue; }
    const a = accs(l.id).find(x => x.name === String(an).trim()); if (!a) { err('الخزن', r + 1, 'خزنة غير معروفة: ' + an); continue; }
    const amt = numOrNull(bv, 'الخزن', r + 1, 'الرصيد'); if (!amt) continue;
    if (movesOf(a.id).length) { warn('الخزن', r + 1, `${l.name} / ${a.name} فيها حركات سابقة، فلن يُضاف رصيد افتتاحي`); continue; }
    P.cash.push({ a, amt });
  }
  const rc = rowsOf('الزبائن');
  if (rc) for (let r = 1; r < rc.length; r++) {
    const [n, ph, t, ad, nt] = rc[r].map(x => String(x ?? '').trim()); if (!n) { if (ph) err('الزبائن', r + 1, 'زبون بلا اسم'); continue; }
    const type = /جملة/.test(t) ? 'wholesale' : 'retail';
    const dup = customers().find(x => (ph && x.phone && x.phone.replace(/\D/g, '') === ph.replace(/\D/g, '')) || x.name === n) || P.customers.find(x => x.name === n || (ph && x.phone === ph));
    if (dup) { warn('الزبائن', r + 1, 'موجود مسبقاً: ' + n); continue; }
    P.customers.push({ name: n, phone: ph, type, address: ad, note: nt });
  }
  const rs = rowsOf('الموردون');
  if (rs) for (let r = 1; r < rs.length; r++) {
    const [n, ph, k, cu, bv, nt] = rs[r].map(x => String(x ?? '').trim()); if (!n) continue;
    if (suppliers().some(x => x.name === n) || P.suppliers.some(x => x.name === n)) { warn('الموردون', r + 1, 'موجود مسبقاً: ' + n); continue; }
    const bal_ = numOrNull(bv, 'الموردون', r + 1, 'المستحق');
    P.suppliers.push({ name: n, phone: ph, kind: /استيراد/.test(k) ? 'import' : 'local', currency: /جنيه/.test(cu) ? 'SDG' : 'USD', note: nt, bal: bal_ || 0 });
  }
  return P;
}
function xlPreview(P) {
  const nNew = P.items.filter(i => !i.existing).length, nUpd = P.items.length - nNew;
  const e = P.errors, w = P.warns;
  return `${e.length ? `<div class="banner bad"><div class="sp"><b>${e.length} خطأ يجب تصحيحه في الملف قبل الاستيراد:</b></div></div>${list(e.slice(0, 40).map(x => cell({ icon: 'alert', tint: 'var(--red)', title: esc(x.m), sub: esc(x.sh) + (x.r ? ' · سطر ' + x.r : '') })))}` : ''}
    ${sect('نتيجة فحص الملف')}${tiles([['أصناف جديدة', nNew], ['أصناف تُحدَّث أسعارها', nUpd], ['أرصدة مخزون', P.stock.length + ' سطر'], ['أرصدة خزن', P.cash.length],
      ['زبائن', P.customers.length], ['موردون', P.suppliers.length, P.suppliers.filter(s => s.bal).length ? P.suppliers.filter(s => s.bal).length + ' لهم مستحقات' : '']])}
    ${w.length ? `${sect('تنبيهات (لن تمنع الاستيراد)', w.length)}${list(w.slice(0, 30).map(x => cell({ icon: 'alert', tint: 'var(--orange)', title: esc(x.m), sub: esc(x.sh) + (x.r ? ' · سطر ' + x.r : '') })))}` : ''}
    ${!e.length && (P.items.length + P.cash.length + P.customers.length + P.suppliers.length) ? `<button class="btn pri" style="width:100%;min-height:50px" onclick="App.xlApply()">استيراد البيانات</button>
      <p class="muted center">الأرصدة الافتتاحية تُسجَّل بتاريخ اليوم ${today()}.</p>` : ''}`;
}
async function xlApply() {
  const P = S.xl; if (!P || P.errors.length) return;
  if (P.stock.length || P.cash.length) for (const l of locs()) if (locked(l.id, today())) return note('يوم اليوم مُقفل في ' + l.name + '. الاستيراد يحتاج يوماً مفتوحاً.');
  if (!(await ask(`سيتم إدخال ${P.items.length} صنف و${P.stock.length} رصيد مخزون و${P.cash.length} رصيد خزنة و${P.customers.length} زبون و${P.suppliers.length} مورد. متابعة؟`))) return;
  $('#xlres').innerHTML = '<p class="muted center">جارٍ الاستيراد…</p>';
  const ids = {};
  for (const it of P.items) {
    const data = { retail_usd: it.retail || null, wholesale_usd: it.whole || null, min_qty: it.min || 0 };
    if (it.existing) { await logPrice(it.existing, data, 'import'); await upd('items', it.existing, data, 'import'); ids[it.key] = it.existing.id; }
    else { const n = await add('items', { ...data, category_id: it.cat.id, code: nextCode(it.cat), brand: it.brand, model: it.model, specs: it.specs, unit: it.cat.unit, units: it.cat.units || [], note: '', active: true }, 'import'); ids[it.key] = n.id; }
  }
  for (const s_ of P.stock) await addStock({ item_id: ids[s_.key], location_id: s_.loc.id, date: today(), qty: s_.qty, cost_usd: s_.cost || null, type: 'opening', ref_id: null, note: 'رصيد افتتاحي من Excel' });
  for (const c of P.cash) await addMove({ account_id: c.a.id, location_id: c.a.location_id, date: today(), amount: c.amt, type: 'opening', ref_id: null, note: 'رصيد افتتاحي من Excel' });
  for (const c of P.customers) await add('customers', { ...c, active: true }, 'import');
  for (const s_ of P.suppliers) {
    const { bal: b, ...rest } = s_; const sup = await add('suppliers', { ...rest, active: true }, 'import');
    if (b) await add('purchase_orders', { no: nextNo('purchase_orders', 'PO'), supplier_id: sup.id, location_id: (locs().find(l => l.type === 'warehouse') || locs()[0]).id, currency: sup.currency, date: today(), lines: [], status: 'received', total: b, paid: 0, payments: [], recv: [], extra: 0, received_at: new Date().toISOString(), received_by: S.user.id, note: 'رصيد سابق قبل بدء النظام' }, 'import');
  }
  S.xl = null; App.close(); render(); note('تم الاستيراد بنجاح');
}
