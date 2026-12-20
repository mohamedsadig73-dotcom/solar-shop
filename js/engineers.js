'use strict';
/* ===================== المهندسون ونسبتهم من أجرة التركيب =====================
   المهندس ليس موظفاً براتب: له نسبة من أجرة التركيب في كل فاتورة يركّبها.
   المستحق = مجموع النسب في الفواتير غير الملغاة − ما صُرف له (مصروفات بند «أجرة مهندس» مربوطة به). */
const engineers = () => D('engineers').filter(e => e.active !== false).sort((a, b) => a.name.localeCompare(b.name, 'ar'));
const engCat = () => D('expense_categories').find(c => c.name === 'أجرة مهندس');
const commOf = (install, rate) => Math.round((num(install) || 0) * (num(rate) || 0) / 100);
function engStats(id) {
  const inv = D('invoices').filter(x => x.engineer_id === id && x.status !== 'cancelled' && x.eng_comm);
  const pays = D('expenses').filter(e => e.engineer_id === id && e.status !== 'cancelled');
  const due = inv.reduce((t, x) => t + x.eng_comm, 0), paid = pays.reduce((t, e) => t + e.amount_sdg, 0);
  return { inv, pays, due, paid, bal: due - paid };
}
function vEngineers() {
  const es = engineers(), st = es.map(e => [e, engStats(e.id)]), tot = st.reduce((t, [, s]) => t + Math.max(0, s.bal), 0);
  return (isMgr() ? `<div class="toolbar"><button class="btn pri" onclick="App.engForm()">${icon('plus')} مهندس جديد</button></div>` : '')
    + tiles([['مستحق للمهندسين', fmt(tot, 'SDG'), st.filter(([, s]) => s.bal > 0).length + ' مهندس', tot ? 'neg' : ''], ['صُرف هذا الشهر', fmt(D('expenses').filter(e => e.engineer_id && e.status !== 'cancelled' && e.date.slice(0, 7) === today().slice(0, 7)).reduce((t, e) => t + e.amount_sdg, 0), 'SDG')]])
    + (es.length ? list(st.map(([e, s]) => cell({ icon: 'users', tint: 'var(--indigo)', title: esc(e.name), sub: `نسبته ${iso(e.rate + '%')} من أجرة التركيب · ${s.inv.length} تركيب`,
        end: fmt(s.bal, 'SDG'), endSub: s.bal > 0 ? 'مستحق له' : s.bal < 0 ? 'مدفوع مقدماً' : 'لا شيء', endCls: s.bal > 0 ? 'neg' : '', onclick: `App.engView('${e.id}')` })))
      : emptyState('لا يوجد مهندسون. أضف المهندسين ونسبة كل واحد من أجرة التركيب.', 'users'));
}
function engForm(id) {
  const e = id ? byId('engineers', id) : null;
  modal(e ? 'تعديل ' + e.name : 'مهندس جديد', `<label>الاسم</label><input id="en_n" value="${esc(e?.name || '')}" placeholder="مثال: م. عادل">
    <div class="f2"><div><label>نسبته من أجرة التركيب %</label><input id="en_r" inputmode="decimal" value="${e?.rate ?? ''}" placeholder="مثال: 20"></div><div><label>الهاتف</label><input id="en_p" inputmode="tel" value="${esc(e?.phone || '')}"></div></div>
    <p class="muted">تغيير النسبة يسري على الفواتير الجديدة فقط، والفواتير السابقة تبقى بنسبتها.</p>`,
  async () => {
    const name = v('en_n').trim(), rate = num(v('en_r'));
    if (!name) return mErr('اكتب الاسم');
    if (!(rate >= 0 && rate <= 100)) return mErr('النسبة بين 0 و100');
    if (engineers().some(x => x.name === name && x.id !== id)) return mErr('الاسم موجود');
    if (e) await upd('engineers', e, { name, rate, phone: v('en_p').trim() }, 'edit');
    else await add('engineers', { name, rate, phone: v('en_p').trim(), active: true });
    return true;
  });
}
function engView(id) {
  const e = byId('engineers', id), s = engStats(id);
  modal(e.name, tiles([['المستحق له', fmt(Math.max(0, s.bal), 'SDG'), s.bal < 0 ? 'مدفوع مقدماً ' + fmt(-s.bal, 'SDG') : '', s.bal > 0 ? 'neg' : ''], ['إجمالي نسبته', fmt(s.due, 'SDG'), s.inv.length + ' تركيب'], ['ما صُرف له', fmt(s.paid, 'SDG')], ['النسبة', e.rate + '%', 'من أجرة التركيب']])
    + (isMgr() ? `<div class="toolbar"><button class="btn pri" onclick="App.engPay('${id}')">${icon('dollar')} صرف مستحقات</button><button class="btn" onclick="App.close();App.engForm('${id}')">تعديل</button></div>` : '')
    + sect('التركيبات') + (s.inv.length ? list(s.inv.slice().sort((a, b) => a.date < b.date ? 1 : -1).slice(0, 60).map(x => cell({ icon: 'receipt', tint: 'var(--blue)', title: esc(custName(x.customer_id)), sub: `${esc(iso(x.no))} · ${dayLabel(x.date)} · تركيب ${iso(fmt(x.install, 'SDG'))} × ${iso(x.eng_rate + '%')}`, end: fmt(x.eng_comm, 'SDG'), onclick: `App.invoiceView('${x.id}')` }))) : emptyState('لا توجد تركيبات', 'receipt'))
    + sect('المصروف له') + (s.pays.length ? list(s.pays.slice().sort((a, b) => a.date < b.date ? 1 : -1).map(p => cell({ icon: 'dollar', tint: 'var(--green)', title: fmt(p.amount, p.currency), sub: `${dayLabel(p.date)} · ${esc(byId('cash_accounts', p.account_id)?.name || '')} · ${esc(locName(p.location_id))}${p.note ? ' · ' + esc(p.note) : ''}`, onclick: `App.expenseView('${p.id}')` }))) : emptyState('لم يُصرف له شيء بعد', 'dollar')));
}
function engPay(id) {
  const e = byId('engineers', id), s = engStats(id), L = S.loc, ac = outAccs(L).filter(a => a.currency === 'SDG');
  modal('صرف مستحقات ' + e.name, `<p class="muted">المستحق له الآن ${fmt(Math.max(0, s.bal), 'SDG')}. يُسجَّل الصرف كمصروف بند «أجرة مهندس» في ${esc(locName(L))}.</p>
    <div class="f2"><div><label>المبلغ (ج)</label><input id="ep_a" inputmode="decimal" value="${Math.max(0, s.bal) || ''}"></div><div><label>من خزنة</label><select id="ep_acc">${ac.map(a => `<option value="${a.id}">${esc(a.name)}</option>`).join('')}</select></div></div>
    <label>ملاحظة</label><input id="ep_n" placeholder="مثال: نسبة تركيبات الأسبوع">`,
  async () => {
    const amt = num(v('ep_a')), acc = byId('cash_accounts', v('ep_acc')), cat = engCat(), d = today();
    if (!(amt > 0)) return mErr('اكتب مبلغاً صحيحاً');
    if (!acc) return mErr('اختر الخزنة');
    if (!cat) return mErr('بند «أجرة مهندس» غير موجود في تصنيفات المصروفات');
    if (locked(L, d)) return mErr('يوم اليوم مُقفل');
    if (amt > Math.max(0, s.bal) + 0.5 && !(await ask('المبلغ أكبر من المستحق له، وسيُسجَّل الفرق كدفعة مقدمة. متابعة؟'))) return false;
    if (bal(acc.id) - amt < 0 && !(await ask('رصيد الخزنة لا يكفي وسيصبح سالباً. متابعة؟'))) return false;
    const r = rateFor(d), note_ = (v('ep_n').trim() || 'نسبة تركيب') ;
    const x = await add('expenses', { location_id: L, date: d, category_id: cat.id, amount: amt, account_id: acc.id, currency: 'SDG', rate: r?.rate || null, amount_sdg: amt, amount_usd: r ? round(amt / r.rate, 'USD') : null, note: e.name + ' — ' + note_, photo: null, status: 'active', engineer_id: id });
    await addMove({ account_id: acc.id, location_id: L, date: d, amount: -amt, type: 'expense', ref_id: x.id, note: 'أجرة مهندس — ' + e.name });
    setTimeout(() => engView(id), 0); return true;
  }, 'تسجيل الصرف');
}
// إضافة مهندس سريعة من داخل الفاتورة
async function engQuickAdd() {
  const name = await askText('اسم المهندس:'); if (!name) return;
  const r = await askText('نسبته من أجرة التركيب % (مثال: 20):'); if (r === null) return;
  const rate = num(r); if (!(rate >= 0 && rate <= 100)) return note('نسبة غير صحيحة');
  const e = await add('engineers', { name: name.trim(), rate, phone: '', active: true });
  S.sale.engineer_id = e.id; $('#sbody').innerHTML = saleBody();
}
