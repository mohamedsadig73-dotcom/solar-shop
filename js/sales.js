'use strict';
/* ===================== المبيعات ===================== */
const PTYPE = { retail: 'قطاعي', wholesale: 'جملة' };
const customers = () => D('customers').filter(c => c.active !== false).sort((a, b) => a.name.localeCompare(b.name, 'ar'));
const custName = id => byId('customers', id)?.name || 'زبون نقدي';
const docNo = (store, p, loc) => {
  const l = byId('locations', loc);
  const dl = devLetter(), mine = D(store).filter(x => x.location_id === loc && x.device_id === S.device).length;
  const n = mine + (store === 'invoices' && dl === 'A' ? Math.max(1, settings().start_no || 1) : 1);
  return (p === 'Q' ? 'Q' : '') + ((l?.order ?? 0) + 1) + dl + '-' + String(n).padStart(4, '0');
};
const unitFactor = (it, unit) => unit === it.unit ? 1 : ((it.units || []).find(u => u.n === unit)?.f || 1);
function defPrice(it, ptype, unit) {
  const usd = ptype === 'wholesale' ? (it.wholesale_usd || it.retail_usd) : it.retail_usd;
  const p = priceSDG(usd); return p == null ? '' : p * unitFactor(it, unit);
}
function quoteStatus(q) {
  if (q.status !== 'open') return q.status;
  const exp = new Date(q.date); exp.setDate(exp.getDate() + (q.validity || 0));
  return dstr(exp) < today() ? 'expired' : 'open';
}

/* ---------- واجهة المبيعات ---------- */
function vSales() {
  const sub = S.sub.sales || (S.sub.sales = 'invoices');
  const openQ = D('quotes').filter(q => q.location_id === S.loc && quoteStatus(q) === 'open').length;
  const openW = D('warranty_claims').filter(c => (c.status === 'open' || c.status === 'sent') && (isMgr() || c.location_id === S.loc)).length;
  return head('المبيعات', `<button class="btn sm" onclick="App.calc()">${icon('calc')} حاسبة</button><button class="btn sm" onclick="App.saleForm('quote')">${icon('quote')} عرض سعر</button><button class="btn sm pri" onclick="App.saleForm('invoice')">${icon('plus')} فاتورة</button>`)
    + seg('sales', [['invoices', 'الفواتير'], ['quotes', 'العروض', openQ || ''], ['customers', 'الزبائن'], ['engineers', 'المهندسون'], ['warranty', 'الضمان', openW || '']])
    + { invoices: vInvoices, quotes: vQuotes, customers: vCustomers, engineers: vEngineers, warranty: vWarranty }[sub]();
}
function vInvoices() {
  const f = S.f.inv || (S.f.inv = { from: today(), to: today(), q: '' });
  const q = f.q.trim().toLowerCase();
  const xs = D('invoices').filter(x => x.location_id === S.loc && x.date >= f.from && x.date <= f.to &&
    (!q || (x.no + ' ' + custName(x.customer_id) + ' ' + (byId('customers', x.customer_id)?.phone || '')).toLowerCase().includes(q)))
    .sort((a, b) => a.created_at < b.created_at ? 1 : -1);
  const act = xs.filter(x => x.status !== 'cancelled'), sum = act.reduce((s, x) => s + netTotal(x), 0), canc = xs.length - act.length;
  const days = [...new Set(xs.map(x => x.date))];
  return rangeBar('inv') + searchBox(f.q, `onchange="App.setF('inv','q',this.value)"`, 'رقم الفاتورة أو اسم الزبون أو هاتفه')
    + `<div style="height:10px"></div>` + tiles([['المبيعات', fmt(sum, 'SDG')], ['الفواتير', act.length, canc ? canc + ' ملغاة' : ''], ['متوسط الفاتورة', act.length ? fmt(sum / act.length, 'SDG') : '—']])
    + (xs.length ? days.map(d => { const ds = xs.filter(x => x.date === d); return sect(dayLabel(d), fmt(ds.filter(x => x.status !== 'cancelled').reduce((s, x) => s + netTotal(x), 0), 'SDG')) + list(ds.map(invCell)); }).join('')
      : emptyState('لا توجد فواتير في هذه الفترة', 'receipt'));
}
function invCell(x) {
  const c = x.status === 'cancelled', p0 = x.payments[0] || {};
  const m = p0.method === 'bank' ? 'bank' : byId('cash_accounts', p0.account_id)?.method;
  const ret = (x.returns || []).length;
  return cell({ icon: 'receipt', tint: c ? 'var(--label3)' : PAYTINT[m], title: esc(custName(x.customer_id)),
    sub: `${esc(iso(x.no))} · ${tm(x.created_at)} · ${x.lines.length} بند${x.install ? ' · تركيب' : ''}${ret ? ' · مرتجع' : ''}`,
    end: fmt(x.total - (x.returned_total || 0), 'SDG'), endSub: c ? 'ملغاة' : payLabel(x), endCls: c ? 'neg' : '', dim: c, onclick: `App.invoiceView('${x.id}')` });
}
const payLabel = x => [...new Set(x.payments.map(p => p.method === 'bank' ? 'تمويل ' + p.bank : byId('cash_accounts', p.account_id)?.name))].map(esc).join(' + ');

/* ---------- نموذج الفاتورة / عرض السعر ---------- */
function saleForm(kind, opts = {}) {
  if (!items().length) return note('أضف الأصناف أولاً من المخزون');
  const q = opts.fromQuote ? byId('quotes', opts.fromQuote) : null;
  const ptype = q?.ptype || 'retail';
  S.sale = {
    kind, quote_id: q?.id || null, customer_id: q?.customer_id || '', ptype, newCust: false,
    lines: opts.lines ? opts.lines.map(l => { const it = byId('items', l.item_id); return { item_id: l.item_id, qty: String(l.qty), unit: it.unit, price: String(defPrice(it, 'retail', it.unit)) }; }) : q ? q.lines.map(l => { const it = byId('items', l.item_id); const p = defPrice(it, ptype, l.unit); return { item_id: l.item_id, qty: String(l.uqty), unit: l.unit, price: String(p === '' ? l.price : p) }; }) : [{ item_id: '', qty: '', unit: '', price: '' }],
    discount: q?.discount ? String(q.discount) : '', install: q?.install ? String(q.install) : '', engineer_id: q?.engineer_id || '', note: q?.note || '', validity: '7',
    payments: [{ acc: inAccs(S.loc)[0]?.id || '', amount: '', bank: '' }]
  };
  const title = kind === 'invoice' ? (q ? 'فاتورة من ' + q.no : 'فاتورة جديدة') : 'عرض سعر جديد';
  modal(title + ' — ' + locName(S.loc), `<div id="sbody">${saleBody()}</div>`, saveSale, kind === 'invoice' ? 'حفظ الفاتورة' : 'حفظ عرض السعر');
  if (q) { const t = saleCalc().total; if (Math.round(t) !== Math.round(q.total)) note(`أُعيد التسعير بسعر صرف اليوم: ${fmt(q.total, 'SDG')} ← ${fmt(t, 'SDG')}`); }
}
function saleBody() {
  const s = S.sale, isInv = s.kind === 'invoice';
  return `<div id="scust">${custSection()}</div>
    <label>نوع السعر${isMgr() ? '' : ' <span class="muted">(حسب نوع الزبون)</span>'}</label><select ${isMgr() ? '' : 'disabled'} onchange="App.sPtype(this.value)">${Object.entries(PTYPE).map(([k, n]) => `<option value="${k}" ${s.ptype === k ? 'selected' : ''}>${n}</option>`).join('')}</select>
    <label>البنود</label><div id="slines">${saleLines()}</div>
    <div class="f2"><div><label>أجرة التركيب (ج)</label><input inputmode="decimal" value="${esc(s.install)}" oninput="App.sSet('install',this.value)"></div>
    <div><label>المهندس</label><select onchange="App.sEng(this.value)"><option value="">بدون مهندس</option>${engineers().map(e => `<option value="${e.id}" ${s.engineer_id === e.id ? 'selected' : ''}>${esc(e.name)} · ${e.rate}%</option>`).join('')}${isMgr() ? '<option value="__new">+ مهندس جديد…</option>' : ''}</select></div></div>
    <div class="f2"><div><label>خصم (ج)${isMgr() ? '' : ' — حتى ' + settings().maxDisc + '%'}</label><input inputmode="decimal" value="${esc(s.discount)}" oninput="App.sSet('discount',this.value)"></div>
    ${isInv ? '<div></div>' : `<div><label>صلاحية العرض (أيام)</label><input inputmode="numeric" value="${esc(s.validity)}" oninput="App.sSet('validity',this.value,1)"></div>`}</div>
    <label>ملاحظة</label><input value="${esc(s.note)}" oninput="App.sSet('note',this.value,1)">
    <div id="stot">${saleTotals()}</div>
    ${isInv ? `<label>الدفع</label><div id="spay">${payRows()}</div>` : ''}`;
}
function custSection() {
  const s = S.sale, c = byId('customers', s.customer_id);
  if (s.newCust) return `<div class="line"><b>زبون جديد</b>
    <div class="f2"><div><label>الاسم</label><input id="nc_n"></div><div><label>الهاتف</label><input id="nc_p" inputmode="tel" placeholder="09xxxxxxxx" style="direction:ltr"></div></div>
    <label>النوع</label><select id="nc_t"><option value="retail">قطاعي</option>${isMgr() ? '<option value="wholesale">جملة (فني / محل)</option>' : ''}</select>${isMgr() ? '' : '<div class="muted">زبون الجملة يحدده المدير.</div>'}
    <div class="row" style="margin-top:8px"><button class="btn pri sm" onclick="App.addCustInline()">إضافة</button><button class="btn sm" onclick="S.sale.newCust=false;$('#scust').innerHTML=custSection()">رجوع</button></div></div>`;
  return `<label>الزبون</label><div class="row"><select class="sp" onchange="App.sCust(this.value)"><option value="">زبون نقدي (بدون اسم)</option>${customers().map(x => `<option value="${x.id}" ${x.id === s.customer_id ? 'selected' : ''}>${esc(x.name)}${x.phone ? ' — ' + esc(x.phone) : ''}</option>`).join('')}</select>
    <button class="btn sm" onclick="S.sale.newCust=true;$('#scust').innerHTML=custSection()">+ جديد</button></div>
    ${c?.type === 'wholesale' ? '<div class="muted">زبون جملة</div>' : ''}`;
}
function saleLines() {
  const s = S.sale, L = S.loc;
  return s.lines.map((l, i) => {
    const it = byId('items', l.item_id);
    const base = it ? toBase(it, num(l.qty) || 0, l.unit || it.unit) : 0, avail = it ? stock(it.id, L) : 0;
    return `<div class="line"><div class="row"><select class="sp" onchange="App.slSet(${i},'item_id',this.value,true)">${itemOptions(l.item_id)}</select>
      ${s.lines.length > 1 ? `<button class="btn sm bad" onclick="App.slDel(${i})">حذف</button>` : ''}</div>
      <div class="row" style="margin-top:6px">
        <input inputmode="decimal" placeholder="الكمية" value="${esc(l.qty)}" oninput="App.slSet(${i},'qty',this.value)" style="width:80px">
        <select style="width:auto" onchange="App.slSet(${i},'unit',this.value,true)">${it ? [it.unit].concat((it.units || []).map(u => u.n)).map(u => `<option ${l.unit === u ? 'selected' : ''}>${esc(u)}</option>`).join('') : '<option></option>'}</select>
        <span class="muted">×</span><input class="sp" inputmode="decimal" placeholder="السعر" value="${esc(l.price)}" ${isMgr() ? '' : 'readonly'} oninput="App.slSet(${i},'price',this.value)" style="min-width:90px">
        <b id="lt_${i}" style="direction:ltr;min-width:90px;text-align:left">${fmt((num(l.qty) || 0) * (num(l.price) || 0), 'SDG')}</b></div>
      ${it ? `<div class="muted" id="la_${i}">${s.kind === 'invoice' && base > avail ? `<span class="neg">الرصيد هنا ${fmtQty(it, avail)} فقط</span>` : 'الرصيد هنا ' + fmtQty(it, avail)}${l.price === '' ? ' · <span class="neg">لا يوجد سعر للصنف</span>' : ''}</div>` : ''}</div>`;
  }).join('') + `<button class="btn sm" onclick="App.slAdd()">+ بند آخر</button>`;
}
function saleCalc() {
  const s = S.sale, r = rateFor(today())?.rate || null;
  const sub = s.lines.reduce((t, l) => t + (num(l.qty) || 0) * (num(l.price) || 0), 0);
  const disc = num(s.discount) || 0, inst = num(s.install) || 0, total = sub - disc + inst;
  const paid = s.payments.reduce((t, p) => t + paySDG(p, r), 0);
  return { sub, disc, inst, total, paid, rem: total - paid, r };
}
const payTol = r => Math.max(1, (r || 0) * 0.01);
function paySDG(p, r) {
  const a = num(p.amount) || 0; if (p.acc === 'bank') return a;
  return byId('cash_accounts', p.acc)?.currency === 'USD' ? (r ? a * r : 0) : a;
}
function saleTotals() {
  const c = saleCalc();
  return `<div class="stat" style="margin-top:12px">
    <div class="row"><span class="sp muted">المجموع</span><span style="direction:ltr">${fmt(c.sub, 'SDG')}</span></div>
    ${c.disc ? `<div class="row"><span class="sp muted">الخصم</span><span class="neg" style="direction:ltr">-${fmt(c.disc, 'SDG')}</span></div>` : ''}
    ${c.inst ? `<div class="row"><span class="sp muted">التركيب</span><span style="direction:ltr">${fmt(c.inst, 'SDG')}</span></div>` : ''}
    ${(() => { const e = byId('engineers', S.sale.engineer_id); return e && c.inst ? `<div class="row" style="font-size:13px"><span class="sp muted">نسبة ${esc(e.name)} (${e.rate}%) — تُصرف له من الخزنة لاحقاً</span><span class="muted" style="direction:ltr">${fmt(commOf(c.inst, e.rate), 'SDG')}</span></div>` : ''; })()}
    ${!isMgr() && c.disc > c.sub * settings().maxDisc / 100 + 0.5 ? `<div class="row neg" style="font-size:13px"><span class="sp">الخصم أكبر من المسموح لك</span><span style="direction:ltr">حد أقصى ${fmt(Math.floor(c.sub * settings().maxDisc / 100), 'SDG')}</span></div>` : ''}
    <div class="row" style="font-size:18px"><b class="sp">الإجمالي</b><b style="direction:ltr">${fmt(c.total, 'SDG')}</b></div>
    ${isMgr() && c.r ? `<div class="muted" style="text-align:left">≈ ${fmt(c.total / c.r, 'USD')}</div>` : ''}</div>`;
}
function payRows() {
  const s = S.sale, c = saleCalc(), opts = inAccs(S.loc);
  return s.payments.map((p, i) => {
    const a = byId('cash_accounts', p.acc);
    return `<div class="line"><div class="row"><select class="sp" onchange="App.spSet(${i},'acc',this.value,true)">${opts.map(x => `<option value="${x.id}" ${x.id === p.acc ? 'selected' : ''}>${esc(accName(x))}</option>`).join('')}<option value="bank" ${p.acc === 'bank' ? 'selected' : ''}>تمويل بنكي</option></select>
      <input inputmode="decimal" placeholder="${a?.currency === 'USD' ? 'المبلغ $' : 'المبلغ ج'}" value="${esc(p.amount)}" oninput="App.spSet(${i},'amount',this.value)" onchange="App.spSet(${i},'amount',this.value,true)" style="width:120px">
      ${s.payments.length > 1 ? `<button class="btn sm bad" onclick="App.spDel(${i})">×</button>` : ''}</div>
      ${p.acc === 'bank' ? `<div class="f2" style="margin-top:6px"><input placeholder="اسم البنك الممول" value="${esc(p.bank)}" oninput="App.spSet(${i},'bank',this.value)">
        <select onchange="App.spSet(${i},'bacc',this.value)">${opts.filter(x => x.currency === 'SDG').map(x => `<option value="${x.id}" ${x.id === (p.bacc || bankAcc()) ? 'selected' : ''}>يدخل في: ${esc(x.name)}</option>`).join('')}</select></div>
        <div class="muted" style="font-size:12.5px">البنك يدفع القيمة كاملة اليوم، ويُحاسب الزبون بنفسه.</div>` : ''}
      ${a?.currency === 'USD' && c.r ? `<div class="muted">≈ ${fmt(paySDG(p, c.r), 'SDG')} بسعر ${fmt(c.r, 'SDG')}</div>` : ''}</div>`;
  }).join('') + `<div class="row"><button class="btn sm" onclick="App.spAdd()">+ طريقة دفع أخرى</button><button class="btn sm" onclick="App.spFill()">ضع المتبقي هنا</button><span class="sp"></span>
    <b id="sprem" class="${Math.abs(c.rem) <= payTol(c.r) ? 'pos' : 'neg'}">${Math.abs(c.rem) <= payTol(c.r) ? 'مدفوع بالكامل' : (c.rem > 0 ? 'المتبقي ' : 'زيادة ') + fmt(Math.abs(c.rem), 'SDG')}</b></div>`;
}
function refreshSale(part) {
  if (part === 'lines') $('#slines').innerHTML = saleLines();
  $('#stot').innerHTML = saleTotals();
  if ($('#spay')) $('#spay').innerHTML = payRows();
}
async function saveSale() {
  const s = S.sale, L = S.loc, c = saleCalc(), isInv = s.kind === 'invoice';
  if (!c.r) return mErr('أدخل سعر صرف اليوم أولاً (الإعدادات)');
  if (isInv && locked(L, today())) return mErr('يوم اليوم مُقفل. لا تُسجَّل فواتير بعد اعتماد التقفيل.');
  const lines = [];
  for (const l of s.lines) {
    if (!l.item_id && !l.qty) continue;
    const it = byId('items', l.item_id); if (!it) return mErr('اختر الصنف في كل البنود');
    const q = num(l.qty), p = num(l.price);
    if (!(q > 0)) return mErr('كمية غير صحيحة: ' + itemTitle(it));
    if (!(p > 0)) return mErr('سعر غير صحيح: ' + itemTitle(it));
    const unit = l.unit || it.unit, base = toBase(it, q, unit);
    lines.push({ item_id: it.id, uqty: q, unit, qty: base, price: p, total: q * p, cost_usd: avgCost(it.id) });
  }
  if (!lines.length) return mErr('أضف بنداً واحداً على الأقل');
  if (new Set(lines.map(l => l.item_id)).size !== lines.length) return mErr('الصنف مكرر في أكثر من بند');
  if (c.disc < 0 || c.inst < 0) return mErr('قيمة غير صحيحة');
  if (c.disc > c.sub) return mErr('الخصم أكبر من المجموع');
  if (!isMgr() && c.disc > c.sub * settings().maxDisc / 100) return mErr('الخصم أكبر من المسموح للموظف (' + settings().maxDisc + '%)');
  const eng = byId('engineers', s.engineer_id);
  const base = { location_id: L, date: today(), customer_id: s.customer_id || null, ptype: s.ptype, lines, subtotal: c.sub, discount: c.disc, install: c.inst, engineer: eng?.name || '', engineer_id: eng?.id || null, eng_rate: eng ? eng.rate : null, eng_comm: eng ? commOf(c.inst, eng.rate) : 0, total: c.total, rate: c.r, total_usd: round(c.total / c.r, 'USD'), note: s.note.trim() };
  if (!isInv) {
    const v = parseInt(s.validity) || 7;
    const q = await add('quotes', { ...base, no: docNo('quotes', 'Q', L), validity: v, status: 'open' });
    setTimeout(() => quoteView(q.id), 0); return true;
  }
  // تحقق الدفع: لا بيع بالآجل — المدفوع يساوي الإجمالي
  const pays = [];
  for (const p of s.payments) {
    const amt = num(p.amount); if (!p.amount && s.payments.length > 1) continue;
    if (!(amt > 0)) return mErr('اكتب مبلغ الدفع');
    if (p.acc === 'bank') {
      if (!p.bank.trim()) return mErr('اكتب اسم البنك');
      if (!s.customer_id) return mErr('التمويل البنكي يحتاج اسم الزبون');
      const ba = byId('cash_accounts', p.bacc || bankAcc()); if (!ba) return mErr('اختر الحساب الذي يدخل فيه مبلغ البنك');
      pays.push({ method: 'bank', bank: p.bank.trim(), account_id: ba.id, amount: amt, currency: 'SDG', amount_sdg: amt });
    } else {
      const a = byId('cash_accounts', p.acc); if (!a) return mErr('اختر طريقة الدفع');
      pays.push({ method: 'acc', account_id: a.id, amount: amt, currency: a.currency, amount_sdg: round(paySDG(p, c.r), 'SDG') });
    }
  }
  const paid = pays.reduce((t, p) => t + p.amount_sdg, 0);
  if (Math.abs(paid - c.total) > payTol(c.r)) return mErr(`المدفوع ${fmt(paid, 'SDG')} لا يساوي الإجمالي ${fmt(c.total, 'SDG')}. لا يوجد بيع بالآجل.`);
  const short = lines.filter(l => stock(l.item_id, L) < l.qty);
  if (short.length) {
    if (!isMgr()) return mErr('الرصيد لا يكفي: ' + short.map(l => itemTitle(byId('items', l.item_id))).join('، '));
    if (!(await ask('الرصيد لا يكفي في: ' + short.map(l => itemTitle(byId('items', l.item_id))).join('، ') + '. سيصبح الرصيد سالباً. متابعة؟'))) return false;
  }
  const inv = await add('invoices', { ...base, no: docNo('invoices', 'F', L), payments: pays, quote_id: s.quote_id, status: 'active' });
  for (const l of lines) await addStock({ item_id: l.item_id, location_id: L, date: inv.date, qty: -l.qty, type: 'sale', ref_id: inv.id, note: inv.no });
  for (const p of pays) {
    await addMove({ account_id: p.account_id, location_id: L, date: inv.date, amount: p.amount, type: 'sale', ref_id: inv.id, note: inv.no + ' — ' + (p.method === 'bank' ? 'تمويل ' + p.bank + ' — ' : '') + custName(inv.customer_id) });
  }
  if (s.quote_id) await upd('quotes', byId('quotes', s.quote_id), { status: 'converted', invoice_id: inv.id }, 'convert');
  setTimeout(() => invoiceView(inv.id), 0); return true;
}

/* ---------- عرض الفاتورة / الطباعة / واتساب ---------- */
/* ---------- التفقيط: المبلغ كتابةً ---------- */
function tafqeet(n) {
  n = Math.round(Math.abs(n)); if (!n) return 'صفر';
  const ones = ['', 'واحد', 'اثنان', 'ثلاثة', 'أربعة', 'خمسة', 'ستة', 'سبعة', 'ثمانية', 'تسعة', 'عشرة', 'أحد عشر', 'اثنا عشر', 'ثلاثة عشر', 'أربعة عشر', 'خمسة عشر', 'ستة عشر', 'سبعة عشر', 'ثمانية عشر', 'تسعة عشر'];
  const tens = ['', '', 'عشرون', 'ثلاثون', 'أربعون', 'خمسون', 'ستون', 'سبعون', 'ثمانون', 'تسعون'];
  const hund = ['', 'مائة', 'مائتان', 'ثلاثمائة', 'أربعمائة', 'خمسمائة', 'ستمائة', 'سبعمائة', 'ثمانمائة', 'تسعمائة'];
  const w3 = x => { const h = Math.floor(x / 100), r = x % 100, out = []; if (h) out.push(hund[h]); if (r) { if (r < 20) out.push(ones[r]); else { const o = r % 10, t = Math.floor(r / 10); out.push(o ? ones[o] + ' و' + tens[t] : tens[t]); } } return out.join(' و'); };
  const G = [[1e9, 'مليار', 'ملياران', 'مليارات'], [1e6, 'مليون', 'مليونان', 'ملايين'], [1e3, 'ألف', 'ألفان', 'آلاف']];
  const parts = []; let rest = n;
  for (const [val, s1, s2, pl] of G) { const k = Math.floor(rest / val); rest %= val; if (!k) continue; const r = k % 100;
    // 502 ألف ← «خمسمائة وألفان»، 503 ألف ← «خمسمائة وثلاثة آلاف»
    const tail = r === 1 ? s1 : r === 2 ? s2 : w3(r) + ' ' + (r <= 10 ? pl : s1);
    parts.push(k < 100 ? (k === 1 ? s1 : k === 2 ? s2 : w3(k) + ' ' + (k <= 10 ? pl : s1)) : (r === 0 ? w3(k) + ' ' + s1 : w3(k - r) + ' و' + tail)); }
  if (rest) parts.push(w3(rest));
  return parts.join(' و');
}
const tafqeetSDG = n => 'فقط ' + tafqeet(n) + ' جنيه سوداني لا غير';
const n0 = x => Math.round(x || 0).toLocaleString('en-US');

/* ---------- شعار المحل ---------- */
/* ---------- قالب الفاتورة (على نمط دفتر المحل) ---------- */
function docHTML(x, kind, bankCopy) {
  const st = settings(), cu = byId('customers', x.customer_id), b = brandParts();
  const showInst = x.install && !bankCopy;
  const sub = x.lines.reduce((t, l) => t + l.total, 0);
  const total = bankCopy ? x.total - x.install : x.total;
  const title = kind === 'quote' ? ['عرض سعر', 'QUOTATION'] : bankCopy ? ['فاتورة · نسخة البنك', 'INVOICE · BANK COPY'] : ['فاتورة', 'INVOICE'];
  const ltr = t => `<span class="ltr">${esc(t)}</span>`;
  const pay = kind === 'invoice' && !bankCopy ? x.payments.map(p => p.method === 'bank' ? `<span class="iv-chip">تمويل ${esc(p.bank)} · ${ltr(fmt(p.amount, 'SDG'))}</span>` : `<span class="iv-chip">${esc(byId('cash_accounts', p.account_id)?.name || '')} · ${ltr(fmt(p.amount, p.currency))}</span>`).join('') : '';
  const row = (k, v_) => v_ ? `<div class="iv-kv"><span>${k}</span><b>${v_}</b></div>` : '';
  return `<div id="doc" class="doc iv${x.status === 'cancelled' ? ' void' : ''}">
    <header class="iv-head">${lockupHTML('color')}
      <div class="iv-title"><div class="iv-t1">${title[0]}</div><div class="iv-t2">${title[1]}</div>
        <div class="iv-meta"><div><span>الرقم</span><b class="ltr">${esc(x.no)}</b></div><div><span>التاريخ</span><b class="ltr">${x.date}</b></div></div></div></header>
    <div class="iv-bar"></div>
    <section class="iv-parties">
      <div class="iv-box"><div class="iv-lbl">${kind === 'quote' ? 'مقدَّم إلى' : 'العميل'}</div><div class="iv-cust">${esc(custName(x.customer_id))}</div>
        ${row('الهاتف', cu?.phone ? ltr(cu.phone) : '')}${row('العنوان', esc(cu?.address || ''))}</div>
      <div class="iv-box"><div class="iv-lbl">التفاصيل</div>
        ${row('الفرع', esc(locName(x.location_id)))}${row('المهندس', esc(x.engineer || ''))}${row('أعدّها', esc(userName(x.created_by) || ''))}
        ${kind === 'quote' ? row('صلاحية العرض', x.validity + ' أيام') : ''}</div></section>
    <table class="iv-t"><thead><tr><th class="c">#</th><th>البيان</th><th class="c">الكمية</th><th class="n">سعر الوحدة</th><th class="n">المبلغ</th></tr></thead><tbody>
      ${x.lines.map((l, i) => { const it = byId('items', l.item_id); return `<tr><td class="c"><span class="iv-i">${i + 1}</span></td><td><div class="iv-item">${esc(itemName(it))}</div>${specText(it) ? `<div class="iv-spec">${esc(specText(it))}</div>` : ''}</td><td class="c">${qn(l.uqty)} <small>${esc(l.unit)}</small></td><td class="n">${n0(l.price)}</td><td class="n"><b>${n0(l.total)}</b></td></tr>`; }).join('')}
    </tbody></table>
    <section class="iv-foot">
      <div class="iv-words"><div class="iv-lbl">المبلغ كتابةً</div><div>${tafqeetSDG(total)}</div>${pay ? `<div class="iv-lbl" style="margin-top:10px">طريقة الدفع</div><div class="iv-chips">${pay}</div>` : ''}</div>
      <div class="iv-sum">
        <div><span>المجموع</span><b class="ltr">${n0(sub)}</b></div>
        ${x.discount ? `<div><span>الخصم</span><b class="ltr neg">-${n0(x.discount)}</b></div>` : ''}
        ${showInst ? `<div><span>أجرة التركيب</span><b class="ltr">${n0(x.install)}</b></div>` : ''}
        <div class="iv-grand"><span>الإجمالي</span><b><span class="ltr">${n0(total)}</span> <small>ج.س</small></b></div></div></section>
    <div class="iv-notes">${kind === 'quote' ? `<p>العرض صالح ${x.validity} أيام من تاريخه، والأسعار مرتبطة بسعر صرف الدولار يوم الشراء.</p>` : ''}
      ${bankCopy ? '<p>نسخة البنك: قيمة المعدات فقط بدون أجرة التركيب.</p>' : ''}${st.footer ? `<p>${esc(st.footer)}</p>` : ''}</div>
    <section class="iv-sign"><div><span>توقيع البائع</span></div><div><span>توقيع المستلم</span></div><div class="iv-stamp"><span>ختم المحل</span></div></section>
    <footer class="iv-band"><span>${st.phone ? ltr(st.phone) : ''}</span><span>${esc(st.address || '')}</span><span class="iv-thx">شكراً لثقتكم</span></footer>
    ${x.status === 'cancelled' ? `<div class="iv-void">ملغاة</div><div class="banner bad" style="margin-top:10px">سبب الإلغاء: ${esc(x.cancel_reason)}</div>` : ''}</div>`;
}
function waText(x, kind) {
  const shop = byId('meta', 'shop')?.name || '';
  const st = settings();
  const L = [`*${shop}*`, st.phone ? '☎ ' + st.phone : '', `${kind === 'invoice' ? 'فاتورة' : 'عرض سعر'} رقم ${x.no} — ${x.date}`, `المطلوب من السيد: ${custName(x.customer_id)}`, ''].filter((t, i) => t || i === 4);
  for (const l of x.lines) L.push(`• ${itemTitle(byId('items', l.item_id)).replace(/[\u2068\u2069]/g, '')}: ${qn(l.uqty)} ${l.unit} × ${fmt(l.price, 'SDG')} = ${fmt(l.total, 'SDG')}`);
  if (x.discount) L.push(`الخصم: -${fmt(x.discount, 'SDG')}`);
  if (x.install) L.push(`أجرة التركيب: ${fmt(x.install, 'SDG')}`);
  L.push(`*الإجمالي: ${fmt(x.total, 'SDG')}*`);
  L.push(tafqeetSDG(x.total));
  if (kind === 'quote') L.push(`صالح ${x.validity} أيام. الأسعار مرتبطة بسعر صرف الدولار.`);
  if (settings().footer) L.push('', settings().footer);
  return L.join('\n');
}
function waLink(x, kind) {
  let ph = (byId('customers', x.customer_id)?.phone || '').replace(/\D/g, '');
  if (ph.startsWith('00')) ph = ph.slice(2); else if (ph.startsWith('0')) ph = '249' + ph.slice(1); else if (ph && ph.length === 9) ph = '249' + ph;
  return 'https://wa.me/' + ph + '?text=' + encodeURIComponent(waText(x, kind));
}
function docActions(x, kind) {
  return `<div class="row noprint" style="margin-top:12px">
    <a class="btn pri" style="text-decoration:none" href="${waLink(x, kind)}" target="_blank" rel="noopener">إرسال واتساب</a>
    <button class="btn" onclick="App.copyDoc('${x.id}','${kind}')">نسخ النص</button>
    <button class="btn" onclick="App.printDoc()">طباعة</button>
    ${kind === 'invoice' && x.install ? `<button class="btn" onclick="App.bankCopy('${x.id}')">نسخة البنك</button>` : ''}</div>`;
}
function invoiceView(id, bankCopy) {
  const x = byId('invoices', id), act = x.status !== 'cancelled';
  const profit = isMgr() ? x.lines.reduce((t, l, i) => { const kq = l.qty ? (l.qty - retQty(x, i)) / l.qty : 1; return t + (l.cost_usd ? (l.total / x.rate - l.qty * l.cost_usd) * kq : 0); }, 0) : null;
  const rets = (x.returns || []).map(r => cell({ icon: 'undo', tint: 'var(--orange)', title: 'مرتجع ' + r.date, sub: esc(r.reason) + ' · ' + esc(userName(r.by)), end: fmt(r.amount, 'SDG') }));
  const cls = D('warranty_claims').filter(c => c.invoice_id === id).map(c => cell({ icon: 'shield', tint: CLST[c.status][1], title: esc(itemName(byId('items', c.item_id))), sub: esc(iso(c.no)) + ' · ' + CLST[c.status][0], onclick: `App.claimView('${c.id}')` }));
  modal(x.no, docHTML(x, 'invoice', bankCopy) + docActions(x, 'invoice')
    + (rets.length ? `<div class="noprint">${sect('المرتجعات', 'الصافي ' + fmt(netTotal(x), 'SDG'))}${list(rets)}</div>` : '')
    + (cls.length ? `<div class="noprint">${sect('استبدال الضمان')}${list(cls)}</div>` : '')
    + (act ? `<div class="toolbar noprint" style="margin-top:12px">${isMgr() ? `<button class="btn" onclick="App.returnForm('${x.id}')">${icon('undo')} مرتجع</button>` : ''}
        <button class="btn" onclick="App.warrantyForm('${x.id}')">${icon('shield')} استبدال ضمان</button>${isMgr() ? `<button class="btn bad" onclick="App.cancelInvoice('${x.id}')">إلغاء</button>` : ''}</div>` : '')
    + (isMgr() ? `<p class="muted noprint">ربح البنود بالتكلفة: ${fmt(profit, 'USD')} · سعر الصرف ${fmt(x.rate, 'SDG')} · بواسطة ${esc(userName(x.created_by))}</p>` : ''));
}
function quoteView(id) {
  const q = byId('quotes', id), st = quoteStatus(q);
  modal(q.no, docHTML(q, 'quote') + docActions(q, 'quote') + `<div class="row noprint" style="margin-top:10px">
    ${st === 'open' || st === 'expired' ? `<button class="btn amb" onclick="App.close();App.saleForm('invoice',{fromQuote:'${q.id}'})">تحويل إلى فاتورة</button>` : ''}
    ${st === 'converted' ? `<button class="btn" onclick="App.invoiceView('${q.invoice_id}')">عرض الفاتورة</button>` : ''}
    ${st === 'open' ? `<button class="btn bad" onclick="App.cancelQuote('${q.id}')">إلغاء العرض</button>` : ''}</div>`);
}
async function cancelInvoice(id) {
  const x = byId('invoices', id); if (!isMgr() || x.status === 'cancelled') return;
  if (locked(x.location_id, today())) return note('يوم اليوم مُقفل. لا يمكن تسجيل الإلغاء.');
  if ((x.returns || []).length || D('warranty_claims').some(c => c.invoice_id === id)) return note('على الفاتورة مرتجع أو استبدال ضمان، فلا تُلغى كاملة. استخدم المرتجع.');
  const reason = await askText('سبب إلغاء الفاتورة ' + x.no + ' (تُعاد البضاعة للمخزون وتُخصم المبالغ من الخزن):'); if (!reason) return;
  for (const l of x.lines) await addStock({ item_id: l.item_id, location_id: x.location_id, date: today(), qty: l.qty, type: 'sale_cancel', ref_id: x.id, note: 'إلغاء ' + x.no });
  for (const p of x.payments) if (p.account_id) await addMove({ account_id: p.account_id, location_id: x.location_id, date: today(), amount: -p.amount, type: 'sale_cancel', ref_id: x.id, note: 'إلغاء ' + x.no + ': ' + reason });
  await upd('invoices', x, { status: 'cancelled', cancel_reason: reason, cancelled_by: S.user.id }, 'cancel');
  App.close(); render(); note('أُلغيت الفاتورة');
}
async function cancelQuote(id) { const q = byId('quotes', id); await upd('quotes', q, { status: 'cancelled' }, 'cancel'); App.close(); render(); }

/* ---------- عروض الأسعار ---------- */
function vQuotes() {
  const st = { open: 'ساري', expired: 'منتهي', converted: 'تحوّل لفاتورة', cancelled: 'ملغي' };
  const xs = D('quotes').filter(q => q.location_id === S.loc).sort((a, b) => a.created_at < b.created_at ? 1 : -1).slice(0, 100);
  return xs.length ? list(xs.map(q => { const s = quoteStatus(q); return cell({ icon: 'quote', tint: s === 'open' ? 'var(--indigo)' : s === 'converted' ? 'var(--green)' : 'var(--label3)',
    title: esc(custName(q.customer_id)), sub: `${esc(iso(q.no))} · ${dayLabel(q.date)} · ${q.lines.length} بند`, end: fmt(q.total, 'SDG'), endSub: st[s],
    endCls: s === 'open' ? '' : '', dim: s === 'cancelled' || s === 'expired', onclick: `App.quoteView('${q.id}')` }); }))
    : emptyState('لا توجد عروض أسعار. أنشئ عرضاً من زر «عرض سعر».', 'quote');
}

/* ---------- الزبائن ---------- */
function vCustomers() {
  const q = (S.f.cq || '').toLowerCase();
  const xs = customers().filter(c => !q || (c.name + ' ' + (c.phone || '')).toLowerCase().includes(q));
  return `<div class="toolbar"><div class="search" style="flex:1;margin:0">${icon('search')}<input type="search" value="${esc(S.f.cq || '')}" placeholder="بحث بالاسم أو الهاتف" onchange="S.f.cq=this.value;render()"></div>
    <button class="btn sm pri" style="flex:none" onclick="App.custForm()">${icon('plus')} زبون</button></div>`
    + (xs.length ? list(xs.map(c => { const inv = D('invoices').filter(x => x.customer_id === c.id && x.status !== 'cancelled');
      return cell({ letter: c.name.trim()[0], tint: c.type === 'wholesale' ? 'var(--indigo)' : 'var(--blue)', title: esc(c.name),
        sub: `${c.phone ? esc(iso(c.phone)) + ' · ' : ''}${PTYPE[c.type]}`, end: fmt(inv.reduce((s, x) => s + netTotal(x), 0), 'SDG'), endSub: inv.length + ' فاتورة', onclick: `App.custView('${c.id}')` }); }))
      : emptyState('لا يوجد زبائن', 'users'));
}
function custForm(id) {
  const c = id ? byId('customers', id) : null;
  modal(c ? 'تعديل زبون' : 'زبون جديد', `<label>الاسم</label><input id="cu_n" value="${esc(c?.name || '')}">
    <div class="f2"><div><label>الهاتف</label><input id="cu_p" inputmode="tel" style="direction:ltr" value="${esc(c?.phone || '')}"></div>
    <div><label>النوع</label><select id="cu_t" ${isMgr() ? '' : 'disabled'}><option value="retail">قطاعي</option><option value="wholesale" ${c?.type === 'wholesale' ? 'selected' : ''}>جملة (فني / محل)</option></select></div></div>
    <label>العنوان</label><input id="cu_a" value="${esc(c?.address || '')}"><label>ملاحظة</label><input id="cu_x" value="${esc(c?.note || '')}">`,
  async () => {
    const n = v('cu_n').trim(), ph = v('cu_p').trim(); if (!n) return mErr('اكتب الاسم');
    const dup = ph && customers().find(x => x.id !== c?.id && x.phone && x.phone.replace(/\D/g, '') === ph.replace(/\D/g, ''));
    if (dup) return mErr('هذا الرقم مسجل باسم: ' + dup.name);
    const data = { name: n, phone: ph, type: isMgr() ? v('cu_t') : (c?.type || 'retail'), address: v('cu_a').trim(), note: v('cu_x').trim() };
    if (c) await upd('customers', c, data); else await add('customers', { ...data, active: true });
    return true;
  });
}
function custView(id) {
  const c = byId('customers', id);
  const inv = D('invoices').filter(x => x.customer_id === id).sort((a, b) => a.created_at < b.created_at ? 1 : -1);
  const qs = D('quotes').filter(x => x.customer_id === id).sort((a, b) => a.created_at < b.created_at ? 1 : -1);
  const act = inv.filter(x => x.status !== 'cancelled');
  modal(c.name, `<p class="muted" style="margin:0 4px 10px">${c.phone ? esc(iso(c.phone)) + ' · ' : ''}${PTYPE[c.type]}${c.address ? ' · ' + esc(c.address) : ''}</p>${c.note ? `<div class="card">${esc(c.note)}</div>` : ''}
    ${tiles([['المشتريات', fmt(act.reduce((s, x) => s + netTotal(x), 0), 'SDG'), act.length + ' فاتورة'], ['آخر شراء', act[0] ? dayLabel(act[0].date) : '—']])}
    ${sect('الفواتير')}${inv.length ? list(inv.map(invCell)) : emptyState('لا توجد فواتير', 'receipt')}
    ${qs.length ? sect('عروض الأسعار') + list(qs.map(q => cell({ icon: 'quote', tint: 'var(--indigo)', title: esc(iso(q.no)), sub: dayLabel(q.date), end: fmt(q.total, 'SDG'), onclick: `App.quoteView('${q.id}')` }))) : ''}
    <div class="toolbar"><button class="btn" onclick="App.custForm('${id}')">تعديل البيانات</button><button class="btn pri" onclick="App.close();App.saleForm('invoice');App.sCust('${id}')">${icon('plus')} فاتورة له</button></div>`);
}

/* ---------- مستحقات البنوك ---------- */
const bankAcc = () => (byId('cash_accounts', 'acc-bankak')?.active !== false && byId('cash_accounts', 'acc-bankak') || accs(S.loc).find(a => a.currency === 'SDG'))?.id || '';
function vBanks() {
  const xs = D('bank_receivables').filter(b => b.status !== 'cancelled').sort((a, b) => (a.status === 'open' ? 0 : 1) - (b.status === 'open' ? 0 : 1) || (a.date < b.date ? -1 : 1));
  const open = xs.filter(b => b.status === 'open');
  const age = d => Math.round((new Date(today()) - new Date(d)) / 864e5);
  return tiles([['المستحق على البنوك', fmt(open.reduce((s, b) => s + b.amount - b.paid, 0), 'SDG'), open.length + ' تمويل مفتوح', open.length ? 'neg' : ''],
      ['المُحصّل', fmt(xs.reduce((s, b) => s + b.paid, 0), 'SDG')]])
    + (xs.length ? list(xs.map(b => { const x = byId('invoices', b.invoice_id), o = b.status === 'open';
      return cell({ icon: 'bank', tint: o ? (age(b.date) > 30 ? 'var(--red)' : 'var(--teal)') : 'var(--green)', title: esc(b.bank) + ' · ' + esc(custName(b.customer_id)),
        sub: `${esc(iso(x?.no || ''))} · ${esc(locName(b.location_id))} · ${o ? 'منذ ' + age(b.date) + ' يوم' : 'مُحصّل بالكامل'}`,
        end: fmt(o ? b.amount - b.paid : b.amount, 'SDG'), endSub: o ? (b.paid ? 'حُصّل ' + fmt(b.paid, 'SDG') : 'لم يُحصّل شيء') : '', endCls: o ? 'neg' : 'pos',
        onclick: o && isMgr() ? `App.collectBank('${b.id}')` : `App.invoiceView('${b.invoice_id}')` }); }))
      : emptyState('لا توجد مستحقات بنكية', 'bank'));
}
function collectBank(id) {
  const b = byId('bank_receivables', id), rem = b.amount - b.paid;
  modal('تحصيل من ' + b.bank, `<p class="muted">المتبقي ${fmt(rem, 'SDG')}</p>
    <div class="f2"><div><label>المبلغ</label><input id="bk_a" inputmode="decimal" value="${rem}"></div><div><label>التاريخ</label><input id="bk_d" type="date" value="${today()}" max="${today()}"></div></div>
    <label>دخل إلى خزنة</label><select id="bk_acc">${D('cash_accounts').filter(a => a.active !== false && a.currency === 'SDG').map(a => `<option value="${a.id}" ${a.location_id === b.location_id && a.method === 'bankak' ? 'selected' : ''}>${esc(locName(a.location_id))} — ${esc(a.name)}</option>`).join('')}</select>`,
  async () => {
    const amt = num(v('bk_a')), d = v('bk_d'), a = byId('cash_accounts', v('bk_acc'));
    if (!(amt > 0) || amt > rem + 0.5) return mErr('مبلغ غير صحيح');
    if (locked(a.location_id, d)) return mErr('هذا اليوم مُقفل في ذلك الفرع');
    await addMove({ account_id: a.id, location_id: a.location_id, date: d, amount: amt, type: 'bank_collect', ref_id: b.id, note: 'تحصيل ' + b.bank + ' — ' + (byId('invoices', b.invoice_id)?.no || '') });
    const paid = b.paid + amt; await upd('bank_receivables', b, { paid, status: paid >= b.amount - 0.5 ? 'closed' : 'open' }, 'collect');
    return true;
  }, 'تسجيل التحصيل');
}

/* ---------- تقرير المبيعات والربح ---------- */
function salesReport(f) {
  const inLoc = x => f.loc === 'all' || x.location_id === f.loc;
  const inv = D('invoices').filter(x => x.status !== 'cancelled' && inLoc(x) && x.date >= f.from && x.date <= f.to);
  const sales = inv.reduce((s, x) => s + netTotal(x), 0);
  const head = `<div class="grid" style="margin-bottom:12px"><div class="stat"><div class="k">المبيعات (${inv.length} فاتورة)</div><div class="v">${fmt(sales, 'SDG')}</div></div>`;
  if (!isMgr()) return head + '</div>';
  let rev = 0, cogs = 0, inst = 0, miss = 0; const byCat = {};
  for (const x of inv) {
    inst += (x.install - (x.returned_install || 0)) / x.rate;
    const share = x.subtotal ? (x.subtotal - x.discount) / x.subtotal : 1;
    for (const [li, l] of x.lines.entries()) {
      const kq = l.qty ? (l.qty - retQty(x, li)) / l.qty : 1;
      const r = l.total * share * kq / x.rate, cst = l.cost_usd ? l.qty * kq * l.cost_usd : 0;
      if (!l.cost_usd) miss++;
      rev += r; cogs += cst;
      const cid = byId('items', l.item_id)?.category_id; const k = byCat[cid] || (byCat[cid] = { rev: 0, cogs: 0 });
      k.rev += r; k.cogs += cst;
    }
  }
  const gross = rev - cogs;
  const exU = D('expenses').filter(e => e.status !== 'cancelled' && inLoc(e) && e.date >= f.from && e.date <= f.to).reduce((s, e) => s + (e.amount_usd || 0), 0);
  const net = gross + inst - exU;
  return head + `<div class="stat"><div class="k">المبيعات بالدولار</div><div class="v">${fmt(rev + inst, 'USD')}</div></div>
    <div class="stat"><div class="k">مجمل ربح البضاعة${miss ? ` (${miss} بند بلا تكلفة)` : ''}</div><div class="v ${gross < 0 ? 'neg' : 'pos'}">${fmt(gross, 'USD')}</div><div class="muted">${rev ? Math.round(gross / rev * 100) : 0}% من المبيعات</div></div>
    <div class="stat"><div class="k">أجرة التركيب</div><div class="v">${fmt(inst, 'USD')}</div></div>
    <div class="stat" style="border-color:var(--navy)"><div class="k">صافي الربح بعد المنصرفات</div><div class="v ${net < 0 ? 'neg' : 'pos'}">${fmt(net, 'USD')}</div><div class="muted">مجمل الربح + التركيب − المنصرفات ${fmt(exU, 'USD')}</div></div></div>
    ${(() => { const by = {}; for (const x of inv) if (x.discount) { const k = by[x.created_by] || (by[x.created_by] = { n: 0, d: 0, s: 0 }); k.n++; k.d += x.discount; k.s += x.subtotal; }
      const rows = Object.entries(by).sort((a, b) => b[1].d - a[1].d);
      return rows.length ? sect('الخصومات حسب الموظف') + list(rows.map(([u, k]) => cell({ letter: (userName(u) || '؟')[0], tint: 'var(--orange)', title: esc(userName(u) || '—'), sub: k.n + ' فاتورة بخصم · متوسط ' + iso((k.d / k.s * 100).toFixed(1) + '%'), end: fmt(k.d, 'SDG'), endCls: 'neg' }))) : ''; })()}
    ${sect('الربح حسب التصنيف')}${Object.keys(byCat).length ? list(Object.entries(byCat).sort((a, b) => b[1].rev - a[1].rev).map(([cid, k]) => { const nm = byId('item_categories', cid)?.name || '—', pr = k.rev - k.cogs;
      return cell({ icon: CATICON[nm] || 'box', tint: CATTINT[nm] || 'var(--blue)', title: esc(nm), sub: 'مبيعات ' + fmt(k.rev, 'USD') + ' · تكلفة ' + fmt(k.cogs, 'USD'), end: fmt(pr, 'USD'), endSub: 'هامش ' + (k.rev ? Math.round(pr / k.rev * 100) : 0) + '%', endCls: pr < 0 ? 'neg' : 'pos' }); })) : emptyState('لا توجد مبيعات', 'chart')}`;
}

/* ---------- إعدادات المبيعات ---------- */
function salesSettings() {
  const st = settings();
  return `<div class="card">
    <div class="row"><div class="mark" style="width:64px;height:64px">${brandMark()}</div><div class="sp">
      <label class="btn sm" style="margin:0">رفع شعار المحل<input type="file" accept="image/*" style="display:none" onchange="App.pickLogo(this)"></label>
      ${st.logo ? `<button class="btn sm bad" onclick="App.dropLogo()">حذف الشعار</button>` : '<div class="muted">بدون شعار مرفوع يُرسم شعار من الحرف الأول.</div>'}</div></div>
    <div class="f2"><div><label>اسم المحل بالعربي</label><input id="ss_n" value="${esc(byId('meta', 'shop')?.name || '')}"></div>
    <div><label>الاسم بالإنجليزي</label><input id="ss_e" style="direction:ltr" value="${esc(st.name_en)}"></div></div>
    <div class="f2"><div><label>أرقام الهاتف</label><input id="ss_p" style="direction:ltr" value="${esc(st.phone)}"></div>
    <div><label>رقم أول فاتورة في النظام</label><input id="ss_s" inputmode="numeric" value="${st.start_no}"></div></div>
    <label>العنوان</label><input id="ss_a" value="${esc(st.address)}">
    <label>أقصى خصم للموظف %</label><input id="ss_d" inputmode="decimal" value="${st.maxDisc}">
    <label>تذييل الفاتورة (الضمان والشروط)</label><textarea id="ss_f">${esc(st.footer)}</textarea>
    <button class="btn pri" style="margin-top:8px" onclick="App.saveSalesSettings()">حفظ</button></div>`;
}

