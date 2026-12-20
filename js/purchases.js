'use strict';
/* ===================== المشتريات والموردون ===================== */
const suppliers = () => D('suppliers').filter(x => x.active !== false).sort((a, b) => a.name.localeCompare(b.name, 'ar'));
const supName = id => byId('suppliers', id)?.name || '—';
const poExpected = o => o.lines.reduce((t, l) => t + l.uqty * (l.uprice || 0), 0);
const poTotal = o => o.status === 'received' ? o.total : poExpected(o);
const poRemain = o => poTotal(o) - (o.paid || 0);
const poTol = o => o.currency === 'USD' ? 0.5 : 100;
function supBalance(id) {
  const out = { USD: 0, SDG: 0 };
  for (const o of D('purchase_orders').filter(x => x.supplier_id === id && x.status === 'received')) out[o.currency] += poRemain(o);
  return out;
}
const balText = b => [b.USD > 0.5 ? fmt(b.USD, 'USD') : '', b.SDG > 100 ? fmt(b.SDG, 'SDG') : ''].filter(Boolean).join(' + ') || 'لا شيء';

function vPurchases() {
  if (!isMgr()) return '';
  const sub = S.sub.po || (S.sub.po = 'orders');
  return seg('po', [['orders', 'طلبات الشراء'], ['suppliers', 'الموردون']]) + (sub === 'orders' ? vOrders() : vSuppliers());
}
function vOrders() {
  const f = S.f.po || (S.f.po = { open: true });
  const xs = D('purchase_orders').filter(o => o.status !== 'cancelled' && (isMgr() || o.location_id === S.loc) && (!f.open || o.status === 'ordered' || poRemain(o) > poTol(o)))
    .sort((a, b) => a.created_at < b.created_at ? 1 : -1).slice(0, 150);
  return `<div class="toolbar"><button class="btn pri" onclick="App.poForm()">${icon('cart')} طلب شراء</button><button class="btn ${f.open ? 'pri' : ''}" onclick="S.f.po.open=!S.f.po.open;render()">المفتوحة فقط</button></div>`
    + (xs.length ? list(xs.map(o => { const rem = poRemain(o), ord = o.status === 'ordered';
      return cell({ icon: 'cart', tint: ord ? 'var(--orange)' : rem > poTol(o) ? 'var(--red)' : 'var(--green)', title: esc(supName(o.supplier_id)),
        sub: `${esc(iso(o.no))} · ${dayLabel(o.date)} · ${o.lines.length} صنف · ${esc(locName(o.location_id))}`, end: fmt(poTotal(o), o.currency),
        endSub: ord ? 'بانتظار الاستلام' : rem > poTol(o) ? 'متبقي ' + fmt(rem, o.currency) : 'مسدد', endCls: !ord && rem > poTol(o) ? 'neg' : '', onclick: `App.poView('${o.id}')` }); }))
      : emptyState(f.open ? 'لا توجد طلبات مفتوحة' : 'لا توجد طلبات', 'cart'));
}

/* ---------- طلب الشراء ---------- */
function poForm() {
  if (!isMgr()) return note('المشتريات والموردون للمدير فقط');
  if (!suppliers().length) { note('أضف المورد أولاً'); return supForm(); }
  if (!items().length) return note('أضف الأصناف أولاً');
  newLines('po'); S.poCur = 'USD';
  modal('طلب شراء جديد', `
    <div class="f2"><div><label>المورد</label><select id="po_s" onchange="const s=byId('suppliers',this.value);if(s){S.poCur=s.currency;$('#po_c').value=s.currency;$('#lines').innerHTML=linesEditor()}">${suppliers().map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join('')}</select></div>
    <div><label>عملة الطلب</label><select id="po_c" onchange="S.poCur=this.value;$('#lines').innerHTML=linesEditor()"><option value="USD">دولار</option><option value="SDG">جنيه</option></select></div></div>
    <label>يُستلم في</label><select id="po_l">${locs().map(l => `<option value="${l.id}" ${l.id === S.loc ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}</select>
    <label>البنود (السعر اختياري الآن، ويُثبَّت عند الاستلام)</label><div id="lines">${linesEditor()}</div>
    <label>ملاحظة</label><input id="po_n">`,
  async () => {
    const sup = byId('suppliers', v('po_s')); if (!sup) return mErr('اختر المورد');
    const ls = readLines(true, true); if (!ls) return false;
    const o = await add('purchase_orders', { no: nextNo('purchase_orders', 'PO'), supplier_id: sup.id, location_id: v('po_l'), currency: v('po_c'), date: today(), lines: ls.map(l => ({ item_id: l.item_id, qty: l.qty, uqty: l.uqty, unit: l.unit, uprice: l.uprice })), status: 'ordered', paid: 0, payments: [], note: v('po_n').trim() });
    setTimeout(() => poView(o.id), 0); return true;
  }, 'حفظ الطلب');
  const s0 = suppliers()[0]; S.poCur = s0.currency || 'USD'; $('#po_c').value = S.poCur; $('#lines').innerHTML = linesEditor();
}
function poWa(o) {
  if (!isMgr()) return note('المشتريات والموردون للمدير فقط');
  const shop = byId('meta', 'shop')?.name || '', sup = byId('suppliers', o.supplier_id);
  const t = [`السلام عليكم ${sup?.name || ''}،`, `طلب من *${shop}* رقم ${o.no}:`, ''];
  for (const l of o.lines) t.push(`• ${itemTitle(byId('items', l.item_id)).replace(/[\u2068\u2069]/g, '')}: ${qn(l.uqty)} ${l.unit}${l.uprice ? ' × ' + fmt(l.uprice, o.currency) : ''}`);
  t.push('', `التسليم: ${locName(o.location_id)}`, 'نرجو التأكيد وإفادتنا بالسعر وموعد التسليم.');
  let ph = (sup?.phone || '').replace(/\D/g, '');
  if (ph.startsWith('00')) ph = ph.slice(2); else if (ph.startsWith('0')) ph = '249' + ph.slice(1); else if (ph && ph.length === 9) ph = '249' + ph;
  return 'https://wa.me/' + ph + '?text=' + encodeURIComponent(t.join('\n'));
}
function poView(id) {
  if (!isMgr()) return note('المشتريات والموردون للمدير فقط');
  const o = byId('purchase_orders', id), rem = poRemain(o);
  modal(o.no + ' · ' + supName(o.supplier_id), `
    <div class="muted" style="margin:0 4px">${o.date} · يُستلم في ${esc(locName(o.location_id))} · ${o.currency === 'USD' ? 'بالدولار' : 'بالجنيه'} · ${esc(userName(o.created_by))}</div>
    <div class="row" style="margin:8px 0">${o.status === 'ordered' ? '<span class="chip warn">بانتظار الاستلام</span>' : `<span class="chip ok">استُلم ${o.received_at?.slice(0, 10)} بواسطة ${esc(userName(o.received_by))}</span>`}</div>
    ${list(o.lines.map((l, i) => { const it = byId('items', l.item_id), r = o.recv?.[i]; const q = r ? r.uqty : l.uqty, pr = r ? r.uprice : l.uprice;
      return cell({ title: esc(itemTitle(it)), sub: `مطلوب ${qn(l.uqty)} ${esc(l.unit)}${o.status === 'received' ? ' · وصل ' + qn(r?.uqty || 0) : ''}${pr ? ' × ' + fmt(pr, o.currency) : ''}`, end: pr ? fmt(q * pr, o.currency) : '—', endCls: r && r.uqty < l.uqty ? 'neg' : '' }); })
      .concat(o.extra ? [cell({ title: 'مصاريف ترحيل وجمارك', sub: 'دخلت في تكلفة الأصناف', end: fmt(o.extra, 'SDG') })] : [])
      .concat([cell({ title: '<b>الإجمالي للمورد</b>', end: fmt(poTotal(o), o.currency) })]))}
    ${o.recv_note ? `<div class="banner"><div class="sp">${esc(o.recv_note)}</div></div>` : ''}
    ${sect('السداد')}${(o.payments || []).length ? list(o.payments.map(p => { const a = byId('cash_accounts', p.account_id);
      return cell({ icon: 'up', tint: 'var(--red)', title: esc(locName(a?.location_id)) + ' — ' + esc(a?.name), sub: dayLabel(p.date), end: fmt(p.amount, p.currency), endSub: p.currency !== o.currency ? '= ' + fmt(p.applied, o.currency) : '' }); })) : '<p class="muted center">لم يُدفع شيء بعد</p>'}
    <div class="stat" style="margin-top:8px"><div class="row"><span class="sp">${o.status === 'received' ? 'المتبقي للمورد' : 'المتبقي (تقديري حتى الاستلام)'}</span><b class="${rem > poTol(o) ? 'neg' : 'pos'}" style="direction:ltr">${rem > poTol(o) ? fmt(rem, o.currency) : (rem < -poTol(o) ? 'دفعة مقدمة ' + fmt(-rem, o.currency) : 'مدفوع بالكامل')}</b></div></div>
    <div class="toolbar" style="margin-top:12px">
      ${o.status === 'ordered' ? `<a class="btn" style="text-decoration:none" href="${poWa(o)}" target="_blank" rel="noopener">${icon('chat')} واتساب للمورد</a>
        <button class="btn amb" onclick="App.poReceive('${o.id}')">تأكيد الاستلام</button>` : ''}
      ${isMgr() && rem > poTol(o) ? `<button class="btn pri" onclick="App.poPay('${o.id}')">سداد</button>` : ''}
      ${isMgr() && o.status === 'ordered' && !o.paid ? `<button class="btn bad" onclick="App.poCancel('${o.id}')">حذف الطلب</button>` : ''}</div>`);
}
function poReceive(id) {
  if (!isMgr()) return note('المشتريات والموردون للمدير فقط');
  const o = byId('purchase_orders', id);
  modal('استلام ' + o.no + ' في ' + locName(o.location_id), `<p class="muted">اكتب الكمية التي وصلت فعلاً وسعر الوحدة المتفق عليه (${o.currency === 'USD' ? 'دولار' : 'جنيه'}).</p>
    ${o.lines.map((l, i) => { const it = byId('items', l.item_id); return `<div class="line"><div>${esc(itemTitle(it))}</div>
      <div class="row" style="margin-top:6px"><span class="muted">مطلوب ${qn(l.uqty)} ${esc(l.unit)} · وصل</span><input id="pr_q${i}" inputmode="decimal" value="${l.uqty}" style="width:80px">
      <span class="muted">السعر</span><input id="pr_p${i}" class="sp" inputmode="decimal" value="${l.uprice || ''}" ${isMgr() || !l.uprice ? '' : 'readonly'} style="min-width:90px"></div></div>`; }).join('')}
    <div class="f2"><div><label>مصاريف إضافية بالجنيه (ترحيل، جمارك، تخليص)</label><input id="pr_x" inputmode="decimal" placeholder="0"></div>
    <div><label>دُفعت من</label><select id="pr_xa">${D('cash_accounts').filter(a => a.active !== false && a.currency === 'SDG').map(a => `<option value="${a.id}" ${a.location_id === o.location_id && a.method === 'cash' ? 'selected' : ''}>${esc(locName(a.location_id))} — ${esc(a.name)}</option>`).join('')}</select></div></div>
    <p class="muted">المصاريف الإضافية تُوزَّع على الأصناف حسب قيمتها، فتدخل في تكلفتها الواصلة ولا تُحسب منصرفات.</p>
    <label>ملاحظة (مطلوبة عند وجود نقص)</label><input id="pr_n">`,
  async () => {
    if (o.status !== 'ordered') return mErr('استُلم هذا الطلب مسبقاً');
    const r = rateFor(today()); if (!r) return mErr('أدخل سعر صرف اليوم أولاً');
    if (locked(o.location_id, today())) return mErr('يوم اليوم مُقفل في هذا الفرع');
    const recv = [];
    for (let i = 0; i < o.lines.length; i++) {
      const l = o.lines[i], it = byId('items', l.item_id), q = num(v('pr_q' + i)), p = num(v('pr_p' + i));
      if (isNaN(q) || q < 0) return mErr('كمية غير صحيحة: ' + itemTitle(it));
      if (q > 0 && !(p > 0)) return mErr('اكتب سعر الوحدة: ' + itemTitle(it));
      const base = toBase(it, q, l.unit), pBase = q ? p * q / base : 0;
      recv.push({ uqty: q, uprice: q ? p : 0, qty: base, usd_base: o.currency === 'USD' ? pBase : pBase / r.rate });
    }
    if (!recv.some(x => x.qty > 0)) return mErr('لم يصل أي صنف');
    const short = recv.some((x, i) => x.uqty < o.lines[i].uqty), n = v('pr_n').trim();
    if (short && !n) return mErr('اكتب سبب النقص');
    const extra = num(v('pr_x')) || 0; if (extra < 0) return mErr('المصاريف غير صحيحة');
    const xa = byId('cash_accounts', v('pr_xa'));
    if (extra && locked(xa.location_id, today())) return mErr('يوم اليوم مُقفل في الخزنة المختارة');
    const value = recv.reduce((t, x) => t + x.qty * x.usd_base, 0), extraUSD = extra / r.rate;
    for (let i = 0; i < recv.length; i++) {
      const x = recv[i]; if (!x.qty) continue;
      const alloc = value ? extraUSD * (x.qty * x.usd_base) / value / x.qty : 0;
      await addStock({ item_id: o.lines[i].item_id, location_id: o.location_id, date: today(), qty: x.qty, cost_usd: x.usd_base + alloc, type: 'receipt', ref_id: o.id, note: o.no + ' — ' + supName(o.supplier_id) });
    }
    if (extra) await addMove({ account_id: xa.id, location_id: xa.location_id, date: today(), amount: -extra, type: 'landed_cost', ref_id: o.id, note: 'مصاريف ' + o.no + ' (ترحيل/جمارك)' });
    const total = recv.reduce((t, x) => t + x.uqty * x.uprice, 0);
    await upd('purchase_orders', o, { status: 'received', recv: recv.map(x => ({ uqty: x.uqty, uprice: x.uprice })), total, extra, recv_note: n, received_by: S.user.id, received_at: new Date().toISOString(), rate: r.rate }, 'receive');
    setTimeout(() => poView(o.id), 0); return true;
  }, 'تأكيد الاستلام');
}
function poPay(id) {
  if (!isMgr()) return note('المشتريات والموردون للمدير فقط');
  const o = byId('purchase_orders', id), rem = Math.max(0, poRemain(o)), r = rateFor(today());
  S.poId = id;
  const opts = D('cash_accounts').filter(a => a.active !== false);
  // المورد الخارجي (دولار) يُسدَّد افتراضياً من حساب التحويلات الخارجية، والمحلي من خزنة بالجنيه
  const def = (o.currency === 'USD' && byId('cash_accounts', 'acc-intl')?.active !== false && byId('cash_accounts', 'acc-intl'))
    || opts.find(a => a.location_id === S.loc && a.currency === o.currency) || opts.find(a => a.currency === o.currency) || opts[0];
  const cur = o.currency === 'USD' ? 'دولار' : 'جنيه';
  modal('سداد ' + o.no + ' — ' + supName(o.supplier_id), `
    <div class="tiles"><div class="tile"><span>المتبقي للمورد</span><b>${fmt(rem, o.currency)}</b></div></div>
    <label>المبلغ الذي يُسدَّد للمورد (${cur})</label><input id="pp_s" inputmode="decimal" value="${rem ? round(rem, o.currency) : ''}" oninput="App.ppCalc('s')">
    <div class="chips" style="margin-top:6px"><button class="fchip" onclick="App.ppSet(1)">المتبقي كاملاً</button><button class="fchip" onclick="App.ppSet(0.5)">النصف</button></div>
    <label>من خزنة</label><select id="pp_a" onchange="App.ppCalc('a')">${opts.map(a => `<option value="${a.id}" ${a.id === def.id ? 'selected' : ''}>${esc(locName(a.location_id))} — ${esc(accName(a))} (${fmt(bal(a.id), a.currency)})</option>`).join('')}</select>
    <div class="f2" id="pp_conv"><div><label>يُخصم من الخزنة</label><input id="pp_m" inputmode="decimal" oninput="App.ppCalc('m')"></div>
    <div><label>سعر الصرف</label><input id="pp_r" inputmode="decimal" value="${r?.rate || ''}" oninput="App.ppCalc('r')"></div></div>
    <div id="pp_x" class="muted" style="font-size:13px"></div>
    <div class="f2"><div><label>التاريخ</label><input id="pp_d" type="date" value="${today()}" max="${today()}"></div><div><label>ملاحظة</label><input id="pp_n" placeholder="مثلاً: تحويل بنكك"></div></div>`,
  async () => {
    const a = byId('cash_accounts', v('pp_a')), sv = num(v('pp_s')), m = num(v('pp_m')), rr = num(v('pp_r')), d = v('pp_d');
    const same = a.currency === o.currency;
    if (!(sv > 0) || !(same || m > 0)) return mErr('اكتب المبلغ');
    if (!same && !(rr > 0)) return mErr('اكتب سعر الصرف');
    if (locked(a.location_id, d)) return mErr('هذا اليوم مُقفل في تلك الخزنة');
    const out = same ? sv : m, applied = sv;
    if (applied > rem + poTol(o) && !(await ask(`المبلغ أكبر من المتبقي بـ ${fmt(applied - rem, o.currency)}، وسيُسجَّل الفرق دفعة مقدمة للمورد. متابعة؟`))) return false;
    if (bal(a.id) < out && !(await ask('رصيد الخزنة لا يكفي وسيصبح سالباً. متابعة؟'))) return false;
    await addMove({ account_id: a.id, location_id: a.location_id, date: d, amount: -out, type: 'supplier_pay', ref_id: o.id, note: 'سداد ' + o.no + ' — ' + supName(o.supplier_id) + (v('pp_n').trim() ? ' — ' + v('pp_n').trim() : '') });
    const payments = (o.payments || []).concat([{ account_id: a.id, amount: out, currency: a.currency, rate: same ? null : rr, applied: round(applied, o.currency), date: d, by: S.user.id }]);
    await upd('purchase_orders', o, { payments, paid: round(payments.reduce((t, p) => t + p.applied, 0), o.currency) }, 'pay');
    setTimeout(() => poView(o.id), 0); return true;
  }, 'تسجيل السداد');
  ppCalc('s');
}
// حقلان مترابطان: ما يُسدَّد للمورد بعملته، وما يُخصم من الخزنة بعملتها — تعديل أحدهما يحسب الآخر
function ppCalc(src) {
  const o = byId('purchase_orders', S.poId), a = byId('cash_accounts', v('pp_a'));
  if (!o || !a || !$('#pp_x')) return;
  const same = a.currency === o.currency, rr = num(v('pp_r')), sv = num(v('pp_s')), m = num(v('pp_m'));
  $('#pp_conv').style.display = same ? 'none' : '';
  // تحويل بين عملة المورد وعملة الخزنة
  const toAcc = x => o.currency === 'USD' ? x * rr : x / rr, toSup = x => o.currency === 'USD' ? x / rr : x * rr;
  if (!same && rr > 0) {
    if (src === 'm') { if (m > 0) $('#pp_s').value = round(toSup(m), o.currency); }
    else if (sv > 0) $('#pp_m').value = round(toAcc(sv), a.currency);
  }
  const s2 = num(v('pp_s')), out = same ? s2 : num(v('pp_m')), rem = Math.max(0, poRemain(o));
  const msgs = [];
  if (out > 0) msgs.push('يُخصم من ' + esc(accName(a)) + ': <b>' + fmt(out, a.currency) + '</b>');
  if (s2 > rem + poTol(o)) msgs.push('<span class="neg">أكبر من المتبقي بـ ' + fmt(s2 - rem, o.currency) + '</span>');
  else if (s2 > 0 && s2 < rem - poTol(o)) msgs.push('يبقى للمورد بعدها ' + fmt(rem - s2, o.currency));
  if (out > bal(a.id)) msgs.push('<span class="neg">رصيد الخزنة لا يكفي</span>');
  $('#pp_x').innerHTML = msgs.join(' · ');
}
function ppSet(f) { const o = byId('purchase_orders', S.poId); $('#pp_s').value = round(Math.max(0, poRemain(o)) * f, o.currency); ppCalc('s'); }
async function poCancel(id) {
  if (!isMgr()) return note('المشتريات والموردون للمدير فقط');
  const o = byId('purchase_orders', id); if (o.status !== 'ordered' || o.paid) return;
  if (!(await ask('حذف طلب الشراء ' + o.no + '؟'))) return;
  await upd('purchase_orders', o, { status: 'cancelled' }, 'cancel'); App.close(); render();
}

/* ---------- الموردون ---------- */
function vSuppliers() {
  if (!isMgr()) return '';
  return `<div class="toolbar"><button class="btn pri" onclick="App.supForm()">${icon('plus')} مورد</button></div>`
    + (suppliers().length ? list(suppliers().map(s => { const b = supBalance(s.id), owed = balText(b) !== 'لا شيء';
      return cell({ letter: s.name.trim()[0], tint: s.kind === 'import' ? 'var(--indigo)' : 'var(--teal)', title: esc(s.name),
        sub: `${s.phone ? esc(iso(s.phone)) + ' · ' : ''}${s.kind === 'import' ? 'استيراد' : 'محلي'} · ${s.currency === 'USD' ? 'دولار' : 'جنيه'}`,
        end: balText(b), endSub: owed ? 'له عندنا' : '', endCls: owed ? 'neg' : '', onclick: `App.supView('${s.id}')` }); }))
      : emptyState('لا يوجد موردون', 'store'));
}
function supForm(id) {
  if (!isMgr()) return note('المشتريات والموردون للمدير فقط');
  const s = id ? byId('suppliers', id) : null;
  modal(s ? 'تعديل مورد' : 'مورد جديد', `<label>الاسم</label><input id="su_n" value="${esc(s?.name || '')}" placeholder="مثلاً: وكيل جينكو - الخرطوم">
    <div class="f2"><div><label>الهاتف (واتساب)</label><input id="su_p" inputmode="tel" style="direction:ltr" value="${esc(s?.phone || '')}"></div>
    <div><label>النوع</label><select id="su_k"><option value="local">محلي</option><option value="import" ${s?.kind === 'import' ? 'selected' : ''}>استيراد</option></select></div></div>
    <label>العملة المعتادة</label><select id="su_c"><option value="USD">دولار</option><option value="SDG" ${s?.currency === 'SDG' ? 'selected' : ''}>جنيه</option></select>
    <label>ملاحظة</label><input id="su_x" value="${esc(s?.note || '')}">`,
  async () => {
    const n = v('su_n').trim(); if (!n) return mErr('اكتب الاسم');
    const data = { name: n, phone: v('su_p').trim(), kind: v('su_k'), currency: v('su_c'), note: v('su_x').trim() };
    if (s) await upd('suppliers', s, data); else await add('suppliers', { ...data, active: true });
    return true;
  });
}
function supView(id) {
  if (!isMgr()) return note('المشتريات والموردون للمدير فقط');
  const s = byId('suppliers', id), os = D('purchase_orders').filter(o => o.supplier_id === id && o.status !== 'cancelled').sort((a, b) => a.created_at < b.created_at ? 1 : -1);
  modal(s.name, `<div class="muted">${s.phone ? esc(iso(s.phone)) + ' · ' : ''}${s.kind === 'import' ? 'استيراد' : 'محلي'}</div>
    <div class="stat" style="margin:10px 0"><div class="k">المستحق للمورد</div><div class="v">${balText(supBalance(id))}</div></div>
    ${os.length ? `<table>${os.map(o => `<tr onclick="App.poView('${o.id}')" style="cursor:pointer"><td>${esc(iso(o.no))}</td><td class="muted">${o.date}</td><td class="n">${fmt(poTotal(o), o.currency)}</td><td class="n ${poRemain(o) > poTol(o) ? 'neg' : 'pos'}">${poRemain(o) > poTol(o) ? 'متبقي ' + fmt(poRemain(o), o.currency) : 'مسدد'}</td></tr>`).join('')}</table>` : '<div class="muted">لا توجد طلبات</div>'}
    <div class="row" style="margin-top:12px"><button class="btn" onclick="App.supForm('${id}')">تعديل</button><button class="btn amb" onclick="App.close();App.poForm()">+ طلب شراء</button></div>`);
}
function payablesReport() {
  if (!isMgr()) return '';
  const rows = suppliers().map(s => ({ s, b: supBalance(s.id) })).filter(x => x.b.USD > 0.5 || x.b.SDG > 100);
  const tU = rows.reduce((t, x) => t + Math.max(0, x.b.USD), 0), tS = rows.reduce((t, x) => t + Math.max(0, x.b.SDG), 0);
  return `<div class="card"><h3>مستحقات الموردين (بضاعة استُلمت ولم تُسدَّد)</h3>
    ${rows.length ? rows.map(x => `<div class="row" style="padding:5px 0;border-bottom:1px solid var(--line)"><span class="sp">${esc(x.s.name)}</span><b class="neg" style="direction:ltr">${balText(x.b)}</b></div>`).join('') + `<div class="row" style="padding-top:8px"><b class="sp">الإجمالي</b><b style="direction:ltr">${balText({ USD: tU, SDG: tS })}</b></div>` : '<div class="empty">لا توجد مستحقات</div>'}</div>`;
}

