'use strict';
/* ===================== الأسعار في سوق متغيّر =====================
   لا جدول ثابت لتغيير الأسعار: المدير يغيّر سعر الدولار متى شاء خلال اليوم،
   ويغيّر أسعار الأصناف فرادى أو دفعة واحدة بنسبة مئوية. كل تغيير يُسجَّل في سجل الأسعار. */
const loc_ = iso_ => { const d = new Date(iso_); return [dstr(d), String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0')]; };
const PF = { retail: ['retail_usd', 'قطاعي'], wholesale: ['wholesale_usd', 'جملة'] };
async function logPrice(it, data, source, note_) {
  for (const [k, [f]] of Object.entries(PF)) {
    if (!(f in data)) continue;
    const o = it?.[f] ?? null, n = data[f] ?? null;
    if (it && o !== n) await add('price_changes', { item_id: it.id, field: k, old: o, new: n, source, note: note_ || '' });
  }
}
function priceLog(id, n = 8) { return D('price_changes').filter(p => p.item_id === id).sort((a, b) => a.created_at < b.created_at ? 1 : -1).slice(0, n); }
function priceLogHTML(id) {
  const xs = priceLog(id); if (!xs.length) return '';
  return sect('سجل الأسعار') + list(xs.map(p => { const up = (p.new || 0) > (p.old || 0), pct = p.old && p.new ? Math.round((p.new - p.old) / p.old * 1000) / 10 : null;
    return cell({ icon: up ? 'up' : 'down', tint: up ? 'var(--red)' : 'var(--green)', title: `${PF[p.field][1]}: ${iso(p.old ? fmt(p.old, 'USD') : '—')} ← ${iso(p.new ? fmt(p.new, 'USD') : '—')}`,
      sub: `${dayLabel(loc_(p.created_at)[0])} ${loc_(p.created_at)[1]} · ${esc(userName(p.created_by) || '')}${p.source === 'bulk' ? ' · تحديث جماعي' : p.source === 'import' ? ' · من Excel' : ''}${p.note ? ' · ' + esc(p.note) : ''}`,
      end: pct == null ? '' : iso((pct > 0 ? '+' : '') + pct + '%'), endCls: up ? 'neg' : 'pos' }); }));
}

// تحديث جماعي بنسبة مئوية
function bulkPriceForm() {
  if (!isMgr()) return;
  const f = S.bp = { cat: '', brand: '', which: 'both', pct: '' };
  modal('تحديث الأسعار دفعة واحدة', `<p class="muted" style="margin-top:0">لما يتغيّر سعر البضاعة عند الموردين: ارفع أو اخفض أسعار تصنيف كامل أو ماركة بنسبة مئوية بالدولار. سعر صرف الدولار يُحدَّث منفصلاً من الإعدادات.</p>
    <div class="f2"><div><label>التصنيف</label><select onchange="App.bpSet('cat',this.value)"><option value="">كل التصنيفات</option>${icats().map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select></div>
    <div><label>الماركة</label><select id="bp_b" onchange="App.bpSet('brand',this.value)">${bpBrands()}</select></div></div>
    <div class="f2"><div><label>السعر</label><select onchange="App.bpSet('which',this.value)"><option value="both">القطاعي والجملة</option><option value="retail">القطاعي فقط</option><option value="wholesale">الجملة فقط</option></select></div>
    <div><label>نسبة التغيير %</label><input inputmode="decimal" placeholder="مثال: 5 أو ‎-3" oninput="App.bpSet('pct',this.value)"></div></div>
    <label>السبب (اختياري)</label><input id="bp_n" placeholder="مثال: زيادة أسعار الوكيل">
    <div id="bp_prev">${bpPreview()}</div>`,
  bulkApply, 'تطبيق التغيير');
}
function bpBrands() { const f = S.bp; return `<option value="">كل الماركات</option>` + [...new Set(items().filter(i => !f.cat || i.category_id === f.cat).map(i => i.brand).filter(Boolean))].sort().map(b => `<option ${f.brand === b ? 'selected' : ''}>${esc(b)}</option>`).join(''); }
function bpItems() { const f = S.bp; return items().filter(i => (!f.cat || i.category_id === f.cat) && (!f.brand || i.brand === f.brand)); }
const bpRound = x => Math.round(x * 100) / 100;
function bpPreview() {
  const f = S.bp, p = num(f.pct), xs = bpItems(), fields = f.which === 'both' ? ['retail', 'wholesale'] : [f.which];
  if (!f.pct || isNaN(p) || p === 0) return `<p class="muted">${xs.length} صنف ضمن الاختيار. اكتب النسبة لعرض الأسعار الجديدة.</p>`;
  if (p <= -90 || p > 500) return '<p class="neg">نسبة غير منطقية</p>';
  const ch = xs.filter(i => fields.some(k => i[PF[k][0]]));
  return sect('معاينة', ch.length + ' صنف') + list(ch.slice(0, 8).map(i => cell({ title: esc(itemTitle(i)),
    sub: fields.filter(k => i[PF[k][0]]).map(k => `${PF[k][1]} ${iso(fmt(i[PF[k][0]], 'USD'))} ← ${iso(fmt(bpRound(i[PF[k][0]] * (1 + p / 100)), 'USD'))}`).join(' · '),
    end: i.retail_usd && fields.includes('retail') ? fmt(priceSDG(bpRound(i.retail_usd * (1 + p / 100))), 'SDG') : '', endSub: 'قطاعي اليوم' })))
    + (ch.length > 8 ? `<p class="muted center">و${ch.length - 8} صنف آخر</p>` : '');
}
async function bulkApply() {
  const f = S.bp, p = num(f.pct), fields = f.which === 'both' ? ['retail', 'wholesale'] : [f.which];
  if (!f.pct || isNaN(p) || p === 0) return mErr('اكتب نسبة التغيير');
  if (p <= -90 || p > 500) return mErr('نسبة غير منطقية');
  const xs = bpItems().filter(i => fields.some(k => i[PF[k][0]])); if (!xs.length) return mErr('لا توجد أصناف بأسعار ضمن الاختيار');
  if (!(await ask(`${p > 0 ? 'رفع' : 'خفض'} ${fields.map(k => PF[k][1]).join(' و')} ${xs.length} صنف بنسبة ${Math.abs(p)}%؟`))) return false;
  const nt = v('bp_n').trim();
  for (const i of xs) {
    const data = {}; for (const k of fields) { const fld = PF[k][0]; if (i[fld]) data[fld] = bpRound(i[fld] * (1 + p / 100)); }
    if (data.wholesale_usd && (data.retail_usd ?? i.retail_usd) && data.wholesale_usd > (data.retail_usd ?? i.retail_usd)) data.wholesale_usd = data.retail_usd ?? i.retail_usd;
    await logPrice(i, data, 'bulk', nt || `${p > 0 ? '+' : ''}${p}%`); await upd('items', i, data, 'price_bulk');
  }
  note(`تم تحديث أسعار ${xs.length} صنف`); return true;
}
// آخر أسعار الصرف المسجّلة (قد تتغيّر أكثر من مرة في اليوم)
function rateHistoryHTML() {
  const k = r => r.date + '|' + (r.updated_at || r.created_at), xs = D('exchange_rates').slice().sort((a, b) => k(a) < k(b) ? 1 : -1).slice(0, 8);
  return xs.length ? sect('آخر أسعار الصرف') + list(xs.map((r, i) => { const prev = xs[i + 1], d = prev ? r.rate - prev.rate : 0;
    return cell({ icon: 'dollar', tint: 'var(--green)', title: fmt(r.rate, 'SDG'), sub: `${dayLabel(r.date)} ${r.created_at ? loc_(r.created_at)[1] : ''} · ${esc(userName(r.created_by) || '')}`, end: d ? iso((d > 0 ? '+' : '') + n0(d)) : '', endCls: d > 0 ? 'neg' : 'pos' }); })) : '';
}
