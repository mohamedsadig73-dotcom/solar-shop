'use strict';
/* ===================== الرئيسية ===================== */
const WD = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const dayOff = k => { const x = new Date(); x.setDate(x.getDate() + k); return dstr(x); };
function salesOn(L, d) { return D('invoices').filter(x => x.location_id === L && x.date === d && x.status !== 'cancelled'); }
function vHome() {
  const d = today(), L = S.loc, h = new Date().getHours();
  const sales = salesOn(L, d), tot = sales.reduce((s, x) => s + netTotal(x), 0);
  const yest = salesOn(L, dayOff(-1)).reduce((s, x) => s + netTotal(x), 0);
  const week = [-6, -5, -4, -3, -2, -1, 0].map(k => { const dd = dayOff(k); return { d: dd, k, t: salesOn(L, dd).reduce((s, x) => s + netTotal(x), 0) }; });
  const mx = Math.max(1, ...week.map(w => w.t));
  const exps = D('expenses').filter(e => e.location_id === L && e.date === d && e.status !== 'cancelled').reduce((s, e) => s + e.amount_sdg, 0);
  const c = closingOf(L, d), pending = pendingDays(L);
  const delta = yest ? Math.round((tot - yest) / yest * 100) : null;
  const alerts = [
    !todayRate() ? `<div class="banner"><div class="sp">لم يُدخل سعر صرف الدولار لليوم. ${isMgr() ? `<a href="#" onclick="App.rateForm();return false">أدخله الآن</a>` : 'اطلب من المدير إدخاله.'}</div></div>` : '',
    pending.length ? `<div class="banner bad"><div class="sp">${pending.length} يوم لم يُقفل: ${pending.map(x => `<a href="#" onclick="App.openClosing('${x}');return false">${x.slice(5)}</a>`).join('، ')}</div></div>` : '',
    incomingBanner(L),
    (() => { if (!isMgr()) return ''; const os = openShorts(); return os.length ? `<div class="banner bad"><div class="sp"><b>${os.length === 1 ? 'تحويل وصل ناقصاً' : os.length + ' تحويلات وصلت ناقصة'}</b> ${os.length === 1 ? 'ويحتاج' : 'وتحتاج'} تسوية: ${os.slice(0, 3).map(t => `<a href="#" onclick="App.transferView('${t.id}');return false">${esc(t.no)} ← ${esc(locName(t.to_id))}</a>`).join('، ')}</div></div>` : ''; })(),
    (() => { const n = D('warranty_claims').filter(c => c.location_id === L && c.status === 'open').length; return n ? `<div class="banner"><div class="sp">${n} قطعة معطلة عند المحل تنتظر الإرسال للوكيل. <a href="#" onclick="S.sub.sales='warranty';App.go('sales');return false">عرض</a></div></div>` : ''; })()].join('');
  return `<h2 style="margin-bottom:2px">${h < 12 ? 'صباح الخير' : 'مساء الخير'}، ${esc(S.user.name)}</h2>
  <p class="sub" style="margin:0 0 14px">${WD[new Date().getDay()]} ${d}</p>
  ${alerts}
  <div class="qa">
    <button onclick="App.saleForm('invoice')"><i style="background:var(--blue)">${icon('receipt')}</i>فاتورة</button>
    <button onclick="App.saleForm('quote')"><i style="background:var(--indigo)">${icon('quote')}</i>عرض سعر</button>
    <button onclick="App.calc()"><i style="background:var(--teal)">${icon('calc')}</i>الحاسبة</button>
    <button onclick="App.expenseForm()"><i style="background:var(--orange)">${icon('minus')}</i>مصروف</button>
    <button onclick="App.openClosing('${d}')"><i style="background:var(--green)">${icon('check')}</i>التقفيل</button>
  </div>
  <div class="hero">
    <div class="row"><span class="muted sp">مبيعات اليوم</span>${delta == null ? '' : `<span class="chip ${delta >= 0 ? 'ok' : 'bad'}" style="direction:ltr">${delta >= 0 ? '▲' : '▼'} ${Math.abs(delta)}% عن أمس</span>`}</div>
    <div class="big">${fmt(tot, 'SDG')}</div>
    <div class="spark" role="img" aria-label="مبيعات آخر سبعة أيام">${week.map(w => `<div class="${w.k === 0 ? 'today' : ''}" title="${w.d}: ${fmt(w.t, 'SDG')}"><span style="height:${Math.max(3, w.t / mx * 100)}%"></span><small>${w.k === 0 ? 'اليوم' : WD[new Date(w.d + 'T12:00').getDay()].replace('ال', '')}</small></div>`).join('')}</div>
    <div class="kpis"><div><b>${sales.length}</b><span>فاتورة</span></div><div><b>${n0(exps)}</b><span>منصرفات ج</span></div>
      <div><b style="font-size:14px" class="${c?.status === 'approved' ? 'pos' : ''}">${c ? (c.status === 'approved' ? 'معتمد' : 'مسودة') : 'مفتوح'}</b><span>تقفيل اليوم</span></div></div>
  </div>
  <div class="sec-t">الخزن</div>
  <div class="card" style="padding:4px 16px" onclick="App.go('treasury')">
    ${accs(L).concat(isMgr() ? sharedAccs() : []).map(a => `<div class="lrow" style="cursor:pointer"><span class="sp">${esc(accName(a))}</span><b class="${bal(a.id) < 0 ? 'neg' : ''}">${fmt(bal(a.id), a.currency)}</b></div>`).join('') || '<div class="empty">لا توجد خزن</div>'}
  </div>
  ${lowCard(L)}`;
}
function incomingBanner(L) {
  const t = D('stock_transfers').filter(x => x.status === 'sent' && x.to_id === L);
  const po = isMgr() ? D('purchase_orders').filter(o => o.status === 'ordered' && o.location_id === L).length : 0;
  return (po ? `<div class="banner"><div class="sp">${po} طلب شراء بانتظار الاستلام. <a href="#" onclick="S.sub.stock='purchases';App.go('stock');return false">عرض</a></div></div>` : '') +
    (t.length ? `<div class="banner"><div class="sp">${t.length} تحويل بضاعة في الطريق إليك. <a href="#" onclick="S.sub.stock='transfers';App.go('stock');return false">استلمها الآن</a></div></div>` : '');
}
function lowCard(L) {
  const ls = items().filter(it => low(it, L));
  if (!ls.length) return '';
  return `<div class="row" style="margin:18px 4px 8px"><span class="sec-t sp" style="margin:0">نواقص (${ls.length})</span><a href="#" onclick="S.f.items={q:'',cat:'',low:true};S.sub.stock='items';App.go('stock');return false">عرض الكل</a></div>
    <div class="card" style="padding:4px 16px">${ls.slice(0, 5).map(it => `<div class="lrow"><span class="sp">${esc(itemTitle(it))}</span><b class="neg">${fmtQty(it, stock(it.id, L))}</b></div>`).join('')}</div>`;
}
function pendingDays(L) {
  return memo('pend:' + L, () => {
    const days = new Set(D('cash_moves').filter(m => m.location_id === L && m.date < today()).map(m => m.date));
    return [...days].filter(d => !locked(L, d)).sort().slice(-7);
  });
}
