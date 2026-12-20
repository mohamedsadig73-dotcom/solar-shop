'use strict';
/* ===================== المرتجع الجزئي ===================== */
const netTotal = x => x.total - (x.returned_total || 0);
const retQty = (x, i) => (x.returns || []).reduce((t, r) => t + r.lines.filter(l => l.i === i).reduce((a, l) => a + l.qty, 0), 0);
const hasBankOpen = x => x.payments.some(p => p.method === 'bank');

function returnForm(id) {
  const x = byId('invoices', id);
  if (!isMgr()) return note('المرتجع للمدير فقط');
  if (hasBankOpen(x)) return note('فاتورة بتمويل بنكي: المرتجع يتطلب تسوية مع البنك أولاً.');
  const share = x.subtotal ? (x.subtotal - x.discount) / x.subtotal : 1;
  S.ret = { x, share };
  const opts = outAccs(x.location_id);
  modal('مرتجع من ' + x.no, `<p class="muted" style="margin-top:0">اكتب الكمية المرتجعة لكل بند. البضاعة تعود للمخزون والمبلغ يُرد من الخزنة.</p>
    ${x.lines.map((l, i) => { const it = byId('items', l.item_id), f = l.qty / l.uqty, left = (l.qty - retQty(x, i)) / f;
      return `<div class="line"><div class="row"><b class="sp">${esc(itemTitle(it))}</b></div>
        <div class="row" style="margin-top:6px"><span class="muted sp">بيع ${qn(l.uqty)} ${esc(l.unit)} × ${fmt(l.price * share, 'SDG')}${left < l.uqty ? ' · المتاح ' + qn(left) : ''}</span>
        <input id="rt_${i}" inputmode="decimal" placeholder="0" style="width:90px" ${left <= 0 ? 'disabled' : ''} oninput="App.retCalc()"></div></div>`; }).join('')}
    ${x.install ? `<label>استرداد من أجرة التركيب (ج)</label><input id="rt_inst" inputmode="decimal" placeholder="0" oninput="App.retCalc()">` : ''}
    <div class="f2"><div><label>يُرد من</label><select id="rt_acc">${opts.map(a => `<option value="${a.id}">${esc(accName(a))}</option>`).join('')}</select></div>
    <div><label>المبلغ المسترد (ج)</label><input id="rt_amt" inputmode="decimal"></div></div>
    <div id="rt_max" class="muted"></div>
    <label>السبب</label><input id="rt_r" placeholder="مثلاً: الزبون غيّر حجم المنظومة">`,
  async () => {
    if (locked(x.location_id, today())) return mErr('يوم اليوم مُقفل في هذا الفرع');
    const lines = [];
    for (let i = 0; i < x.lines.length; i++) {
      const raw = v('rt_' + i); if (!raw) continue;
      const l = x.lines[i], f = l.qty / l.uqty, uq = num(raw), left = (l.qty - retQty(x, i)) / f;
      if (!(uq > 0) || uq > left + 1e-9) return mErr('كمية غير صحيحة: ' + itemTitle(byId('items', l.item_id)));
      lines.push({ i, uqty: uq, qty: uq * f });
    }
    const inst = num(v('rt_inst')) || 0;
    if (!lines.length && !inst) return mErr('اكتب كمية مرتجعة واحدة على الأقل');
    const maxAmt = retMax(), amt = num(v('rt_amt'));
    if (!(amt >= 0) || amt > maxAmt + 1) return mErr('المبلغ المسترد يتجاوز قيمة المرتجع (' + fmt(maxAmt, 'SDG') + ')');
    const reason = v('rt_r').trim(); if (!reason) return mErr('اكتب السبب');
    const a = byId('cash_accounts', v('rt_acc'));
    const amtAcc = a.currency === 'USD' ? round(amt / x.rate, 'USD') : amt;
    for (const l of lines) await addStock({ item_id: x.lines[l.i].item_id, location_id: x.location_id, date: today(), qty: l.qty, type: 'return', ref_id: x.id, note: 'مرتجع ' + x.no });
    if (amt) await addMove({ account_id: a.id, location_id: x.location_id, date: today(), amount: -amtAcc, type: 'refund', ref_id: x.id, note: 'مرتجع ' + x.no + ' — ' + reason });
    const returns = (x.returns || []).concat([{ date: today(), lines, install: inst, amount: amt, account_id: a.id, reason, by: S.user.id }]);
    await upd('invoices', x, { returns, returned_total: (x.returned_total || 0) + amt, returned_install: (x.returned_install || 0) + inst }, 'return');
    setTimeout(() => invoiceView(x.id), 0); note('سُجّل المرتجع'); return true;
  }, 'تسجيل المرتجع');
}
function retMax() {
  const { x, share } = S.ret;
  let t = 0;
  x.lines.forEach((l, i) => { const q = num(v('rt_' + i)); if (q > 0) t += q * l.price * share; });
  return t + Math.min(num(v('rt_inst')) || 0, x.install - (x.returned_install || 0));
}
function retCalc() { const m = retMax(); $('#rt_amt').value = m ? Math.round(m) : ''; $('#rt_max').textContent = m ? 'قيمة المرتجع: ' + fmt(m, 'SDG') : ''; }

/* ===================== الاستبدال تحت ضمان الوكيل ===================== */
function warrantyForm(id) {
  const x = byId('invoices', id);
  modal('استبدال ضمان — ' + x.no, `<p class="muted" style="margin-top:0">يأخذ الزبون قطعة سليمة من المخزون الآن، وتُسجَّل المعطلة مطالبةً على الوكيل حتى يستبدلها.</p>
    <label>القطعة المعطلة</label><select id="wa_l">${x.lines.map((l, i) => `<option value="${i}">${esc(itemTitle(byId('items', l.item_id)))}</option>`).join('')}</select>
    <div class="f2"><div><label>العدد</label><input id="wa_q" inputmode="decimal" value="1"></div>
    <div><label>الوكيل / المورد</label><select id="wa_s">${suppliers().map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}<option value="">غير محدد</option></select></div></div>
    <label>وصف العطل</label><input id="wa_n" placeholder="مثلاً: الإنفرتر لا يشحن البطاريات">`,
  async () => {
    const l = x.lines[+v('wa_l')], it = byId('items', l.item_id), q = num(v('wa_q'));
    if (!(q > 0) || q > l.uqty) return mErr('عدد غير صحيح');
    const base = q * l.qty / l.uqty, n = v('wa_n').trim();
    if (!n) return mErr('اكتب وصف العطل');
    if (stock(it.id, x.location_id) < base) return mErr('لا توجد قطعة سليمة في مخزون هذا الفرع. حوّلها من المخزن أولاً.');
    const c = await add('warranty_claims', { no: nextNo('warranty_claims', 'WR'), invoice_id: x.id, customer_id: x.customer_id, item_id: it.id, qty: base, location_id: x.location_id, supplier_id: v('wa_s') || null, date: today(), note: n, status: 'open', cost_usd: l.cost_usd || avgCost(it.id) });
    await addStock({ item_id: it.id, location_id: x.location_id, date: today(), qty: -base, type: 'warranty_out', ref_id: c.id, note: c.no + ' — بديل للزبون ' + custName(x.customer_id) });
    setTimeout(() => claimView(c.id), 0); note('سُلّم البديل للزبون وفُتحت مطالبة على الوكيل'); return true;
  }, 'تسليم البديل للزبون');
}
const CLST = { open: ['عند المحل للوكيل', 'var(--orange)'], sent: ['أُرسلت للوكيل', 'var(--indigo)'], replaced: ['استبدلها الوكيل', 'var(--green)'], rejected: ['رفضها الوكيل', 'var(--red)'] };
function vWarranty() {
  const xs = D('warranty_claims').filter(c => isMgr() || c.location_id === S.loc).sort((a, b) => (a.status === 'replaced' || a.status === 'rejected' ? 1 : 0) - (b.status === 'replaced' || b.status === 'rejected' ? 1 : 0) || (a.created_at < b.created_at ? 1 : -1));
  const openN = xs.filter(c => c.status === 'open' || c.status === 'sent');
  const age = d => Math.round((new Date(today()) - new Date(d)) / 864e5);
  return tiles([['مطالبات مفتوحة', openN.length, openN.length ? 'أقدمها منذ ' + Math.max(...openN.map(c => age(c.date))) + ' يوم' : '', openN.length ? 'neg' : ''],
      ...(isMgr() ? [['قيمتها بالتكلفة', fmt(openN.reduce((s, c) => s + (c.cost_usd || 0) * c.qty, 0), 'USD')]] : [])])
    + (xs.length ? list(xs.map(c => { const it = byId('items', c.item_id), s = CLST[c.status];
      return cell({ icon: 'shield', tint: s[1], title: esc(itemName(it)), sub: `${esc(iso(c.no))} · ${esc(custName(c.customer_id))} · ${dayLabel(c.date)}`, end: s[0], endSub: c.supplier_id ? esc(supName(c.supplier_id)) : '',
        dim: c.status === 'replaced', onclick: `App.claimView('${c.id}')` }); }))
      : emptyState('لا توجد مطالبات ضمان. الاستبدال يبدأ من الفاتورة: زر «استبدال ضمان».', 'shield'));
}
function claimView(id) {
  const c = byId('warranty_claims', id), it = byId('items', c.item_id), s = CLST[c.status], x = byId('invoices', c.invoice_id);
  modal(c.no, `<div class="card"><div class="kv"><span>القطعة</span><b>${esc(itemTitle(it))} × ${qn(c.qty)}</b></div>
      <div class="kv"><span>الزبون</span><b>${esc(custName(c.customer_id))}</b></div><div class="kv"><span>الفاتورة</span><b>${esc(iso(x?.no || ''))}</b></div>
      <div class="kv"><span>العطل</span><b>${esc(c.note)}</b></div><div class="kv"><span>الوكيل</span><b>${c.supplier_id ? esc(supName(c.supplier_id)) : '—'}</b></div>
      <div class="kv"><span>الحالة</span><b style="color:${s[1]}">${s[0]}</b></div>${c.closed_note ? `<div class="kv"><span>ملاحظة</span><b>${esc(c.closed_note)}</b></div>` : ''}</div>
    ${c.status === 'open' ? `<button class="btn" style="width:100%;margin-bottom:8px" onclick="App.claimSet('${c.id}','sent')">أُرسلت للوكيل</button>` : ''}
    ${c.status === 'open' || c.status === 'sent' ? `<div class="toolbar"><button class="btn pri" onclick="App.claimSet('${c.id}','replaced')">استلمنا البديل</button><button class="btn bad" onclick="App.claimSet('${c.id}','rejected')">رفضها الوكيل</button></div>` : ''}`);
}
async function claimSet(id, st) {
  const c = byId('warranty_claims', id);
  if (st === 'replaced') {
    await addStock({ item_id: c.item_id, location_id: c.location_id, date: today(), qty: c.qty, type: 'warranty_in', ref_id: c.id, note: c.no + ' — بديل من الوكيل' });
    await upd('warranty_claims', c, { status: 'replaced', closed_at: today() }, 'replaced'); note('عادت قطعة سليمة للمخزون');
  } else if (st === 'rejected') {
    const r = await askText('سبب رفض الوكيل (تُحسب القطعة خسارة على المحل):'); if (!r) return;
    await upd('warranty_claims', c, { status: 'rejected', closed_at: today(), closed_note: r }, 'rejected');
  } else await upd('warranty_claims', c, { status: 'sent', sent_at: today() }, 'sent');
  claimView(id); render();
}

/* ===================== حاسبة المنظومة ===================== */
const APPL = [
  ['إضاءة LED', 10, 6], ['مروحة سقف', 70, 10], ['مروحة عمودية', 55, 8], ['ثلاجة', 150, 12], ['ديب فريزر', 200, 12], ['تلفزيون', 100, 6],
  ['مكيف 1 طن', 1100, 8], ['مكيف 1.5 طن', 1600, 8], ['مكيف 2 طن', 2100, 8], ['طلمبة ماء منزلية', 750, 2], ['غسالة', 500, 1],
  ['مكواة', 1000, 0.5], ['لابتوب', 60, 6], ['راوتر إنترنت', 15, 24], ['شاحن موبايل', 10, 4], ['كولر ماء', 120, 10]];
const catItems = n => items().filter(i => byId('item_categories', i.category_id)?.name === n);
function calcOpen(fromQuote) {
  S.calc = S.calc || { rows: [['إضاءة LED', 10, 6, 6], ['مروحة سقف', 70, 10, 3], ['ثلاجة', 150, 12, 1], ['تلفزيون', 100, 6, 1]], sun: 6, night: 50, days: 1, panel: '', inv: '', bat: '', dist: 20 };
  modal('حاسبة المنظومة', `<div id="calc">${calcBody()}</div>`);
}
function calcBody() {
  const c = S.calc;
  return `${sect('الأجهزة وساعات تشغيلها يومياً')}<div class="list">${c.rows.map((r, i) => `<div class="cell noic" style="display:block;padding:12px 14px">
      <div class="row" style="flex-wrap:nowrap"><input class="sp" value="${esc(r[0])}" oninput="App.cSet(${i},0,this.value)"><button class="iconbtn" onclick="App.cDel(${i})" aria-label="حذف">${icon('x')}</button></div>
      <div class="calc3"><div><small>العدد</small><input inputmode="decimal" value="${r[3]}" oninput="App.cSet(${i},3,this.value)"></div>
        <div><small>القدرة (واط)</small><input inputmode="decimal" value="${r[1]}" oninput="App.cSet(${i},1,this.value)"></div>
        <div><small>ساعات/يوم</small><input inputmode="decimal" value="${r[2]}" oninput="App.cSet(${i},2,this.value)"></div></div></div>`).join('')}</div>
    <select onchange="App.cAdd(this.value);this.value=''"><option value="">+ أضف جهازاً…</option>${APPL.map((a, i) => `<option value="${i}">${a[0]} (${a[1]} واط)</option>`).join('')}<option value="custom">جهاز آخر</option></select>
    ${sect('الظروف')}<div class="card"><div class="f2">
      <div><label style="margin-top:0">ساعات الشمس الفعالة</label><input inputmode="decimal" value="${c.sun}" oninput="App.cOpt('sun',this.value)"></div>
      <div><label style="margin-top:0">نسبة الاستهلاك ليلاً %</label><input inputmode="decimal" value="${c.night}" oninput="App.cOpt('night',this.value)"></div>
      <div><label>أيام احتياط البطارية</label><input inputmode="decimal" value="${c.days}" oninput="App.cOpt('days',this.value)"></div>
      <div><label>بُعد الألواح عن الإنفرتر (م)</label><input inputmode="decimal" value="${c.dist}" oninput="App.cOpt('dist',this.value)"></div></div></div>
    <div id="cres">${calcResult()}</div>`;
}
function calcSize() {
  const c = S.calc, L = S.loc;
  const rows = c.rows.map(r => ({ n: r[0], w: num(r[1]) || 0, h: num(r[2]) || 0, q: num(r[3]) || 0 }));
  const daily = rows.reduce((t, r) => t + r.w * r.h * r.q, 0), peak = rows.reduce((t, r) => t + r.w * r.q, 0);
  const motor = rows.some(r => /مكيف|ثلاجة|فريزر|طلمبة|غسالة|كولر/.test(r.n));
  const invNeed = peak * (motor ? 1.5 : 1.25);
  const pref = (xs, f) => xs.slice().sort((a, b) => f(a, b) || (stock(b.id, L) > 0) - (stock(a.id, L) > 0));
  const invs = catItems('إنفرترات').filter(i => i.specs?.kw);
  let inv = byId('items', c.inv) || pref(invs.filter(i => i.specs.kw * 1000 >= invNeed), (a, b) => a.specs.kw - b.specs.kw)[0] || pref(invs, (a, b) => b.specs.kw - a.specs.kw)[0];
  const invN = inv ? Math.max(1, Math.ceil(invNeed / (inv.specs.kw * 1000))) : 0;
  const sysV = inv?.specs?.v || (invNeed > 3000 ? 48 : 24);
  const pvW = daily / ((num(c.sun) || 6) * 0.75);
  const panels = catItems('ألواح شمسية').filter(i => i.specs?.w);
  const pan = byId('items', c.panel) || pref(panels, (a, b) => b.specs.w - a.specs.w)[0];
  const panN = pan ? Math.max(1, Math.ceil(pvW / pan.specs.w)) : 0;
  const nightWh = daily * (num(c.night) || 0) / 100 * (num(c.days) || 1);
  const bats = catItems('بطاريات').filter(i => i.specs?.v && i.specs?.ah && sysV % i.specs.v === 0);
  const batCount = b => { const dod = b.specs.chem === 'ليثيوم' ? 0.9 : 0.5, ser = sysV / b.specs.v; return ser * Math.max(1, Math.ceil(nightWh / (sysV * b.specs.ah * dod))); };
  const bat = nightWh > 0 ? (byId('items', c.bat) || bats.slice().sort((a, b) => batCount(a) * (a.retail_usd || 1e9) - batCount(b) * (b.retail_usd || 1e9))[0]) : null;
  const batN = bat ? batCount(bat) : 0;
  const cables = catItems('كوابل').filter(i => i.specs?.type === 'DC').sort((a, b) => (b.specs.mm || 0) - (a.specs.mm || 0));
  const cab = cables[0], cabM = Math.ceil((num(c.dist) || 20) * 2 * 1.1);
  const mc4 = items().find(i => /MC4/.test(i.model || '')), brk = items().find(i => /MCB/i.test(i.model || '')), spd = items().find(i => /SPD/i.test(i.model || ''));
  const lines = [[pan, panN], [inv, invN], [bat, batN], [cab, cabM], [mc4, mc4 ? 4 + Math.ceil(panN / 2) * 2 : 0], [brk, brk ? 2 : 0], [spd, spd ? 1 : 0]].filter(([i, q]) => i && q > 0);
  return { daily, peak, invNeed, motor, sysV, pvW, nightWh, inv, invN, pan, panN, bat, batN, lines, invs, panels, bats };
}
function calcResult() {
  const r = calcSize(), L = S.loc;
  if (!r.daily) return emptyState('أضف الأجهزة لحساب المنظومة', 'calc');
  const total = r.lines.reduce((t, [i, q]) => t + (priceSDG(i.retail_usd) || 0) * q, 0);
  const sel = (key, xs, cur, lbl) => `<select onchange="App.cOpt('${key}',this.value)"><option value="">${lbl} (تلقائي)</option>${xs.map(i => `<option value="${i.id}" ${S.calc[key] === i.id ? 'selected' : ''}>${esc(itemTitle(i))}</option>`).join('')}</select>`;
  return `${sect('النتيجة')}${tiles([['الاستهلاك اليومي', qn(r.daily / 1000) + ' kWh'], ['أعلى حمل', qn(r.peak / 1000) + ' kW', r.motor ? 'فيه أجهزة بمحركات' : ''], ['قدرة الألواح', qn(r.pvW / 1000) + ' kW'], ['تخزين ليلي', qn(r.nightWh / 1000) + ' kWh', 'جهد النظام ' + r.sysV + 'V']])}
    ${list(r.lines.map(([i, q]) => { const nm = byId('item_categories', i.category_id)?.name, av = stock(i.id, L);
      return cell({ icon: CATICON[nm] || 'box', tint: CATTINT[nm], title: esc(itemTitle(i)), sub: av >= q ? 'متوفر هنا (' + qn(av) + ')' : '<span class="neg">المتوفر هنا ' + qn(av) + ' فقط</span>', end: qn(q) + ' ' + esc(i.unit), endSub: priceSDG(i.retail_usd) ? fmt(priceSDG(i.retail_usd) * q, 'SDG') : 'بلا سعر' }); }))}
    <div class="card"><div class="row"><b class="sp">التقدير بدون التركيب</b><b style="direction:ltr">${fmt(total, 'SDG')}</b></div></div>
    <details class="card"><summary style="cursor:pointer;font-weight:600">تغيير الأصناف المقترحة</summary>
      <label>الإنفرتر</label>${sel('inv', r.invs, r.inv, 'الإنفرتر')}<label>الألواح</label>${sel('panel', r.panels, r.pan, 'اللوح')}<label>البطاريات</label>${sel('bat', r.bats, r.bat, 'البطارية')}</details>
    <p class="muted">الحساب: الألواح = الاستهلاك ÷ (ساعات الشمس × 75% كفاءة). الإنفرتر ≥ أعلى حمل × ${r.motor ? '1.5 لوجود محركات' : '1.25'}. البطاريات تغطي الاستهلاك الليلي بعمق تفريغ 90% لليثيوم و50% للجل. المهندس يراجع النتيجة قبل التركيب.</p>
    <button class="btn pri" style="width:100%;min-height:50px" onclick="App.calcToQuote()">${icon('quote')} تحويل إلى عرض سعر</button>`;
}
