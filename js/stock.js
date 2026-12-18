'use strict';
/* ===================== الأصناف والمخزون ===================== */
const SEED_ITEM_CATS = [
  { name: 'ألواح شمسية', prefix: 'PNL', unit: 'حبة', units: [], fields: [{ k: 'w', n: 'القدرة', u: 'واط', t: 'num' }, { k: 'type', n: 'النوع', t: 'opt', o: ['Mono', 'Poly', 'Bifacial'] }] },
  { name: 'إنفرترات', prefix: 'INV', unit: 'حبة', units: [], fields: [{ k: 'kw', n: 'القدرة', u: 'kW', t: 'num' }, { k: 'v', n: 'جهد البطارية', u: 'V', t: 'num' }, { k: 'type', n: 'النوع', t: 'opt', o: ['هايبرد', 'أوف جريد', 'أون جريد'] }] },
  { name: 'بطاريات', prefix: 'BAT', unit: 'حبة', units: [], fields: [{ k: 'chem', n: 'النوع', t: 'opt', o: ['ليثيوم', 'جل', 'سائلة'] }, { k: 'v', n: 'الجهد', u: 'V', t: 'num' }, { k: 'ah', n: 'السعة', u: 'Ah', t: 'num' }] },
  { name: 'منظمات شحن', prefix: 'CHC', unit: 'حبة', units: [], fields: [{ k: 'a', n: 'التيار', u: 'A', t: 'num' }, { k: 'type', n: 'النوع', t: 'opt', o: ['MPPT', 'PWM'] }] },
  { name: 'كوابل', prefix: 'CBL', unit: 'متر', units: [{ n: 'لفة', f: 100 }], fields: [{ k: 'mm', n: 'المقطع', u: 'مم²', t: 'num' }, { k: 'type', n: 'النوع', t: 'opt', o: ['DC', 'AC'] }] },
  { name: 'قواطع وحماية', prefix: 'BRK', unit: 'حبة', units: [], fields: [{ k: 'a', n: 'التيار', u: 'A', t: 'num' }, { k: 'type', n: 'النوع', t: 'opt', o: ['DC', 'AC'] }] },
  { name: 'حوامل وتثبيت', prefix: 'MNT', unit: 'حبة', units: [], fields: [] },
  { name: 'طلمبات', prefix: 'PMP', unit: 'حبة', units: [], fields: [{ k: 'hp', n: 'القدرة', u: 'حصان', t: 'num' }] },
  { name: 'إكسسوارات', prefix: 'ACC', unit: 'حبة', units: [], fields: [] }
];
const SMT = { opening: 'رصيد افتتاحي', receipt: 'استلام بضاعة', transfer_out: 'تحويل صادر', transfer_in: 'تحويل وارد', transfer_cancel: 'إلغاء تحويل', count_adjust: 'تسوية جرد', sale: 'بيع', sale_cancel: 'إلغاء فاتورة', return: 'مرتجع', warranty_out: 'بديل ضمان للزبون', warranty_in: 'بديل من الوكيل' };

async function seedItemCats() {
  for (let i = 0; i < SEED_ITEM_CATS.length; i++) await add('item_categories', { ...SEED_ITEM_CATS[i], order: i, active: true });
}
const icats = () => D('item_categories').filter(c => c.active !== false).sort((a, b) => a.order - b.order);
const items = () => D('items').filter(i => i.active !== false);
const settings = () => Object.assign({ id: 'settings', round: 1000, maxDisc: 5, phone: '', address: '', name_en: '', logo: '', start_no: 1, footer: 'يضمن المحل سلامة التركيب وتشغيل المنظومة عند التسليم. يُرجى الاحتفاظ بالفاتورة.' }, byId('meta', 'settings'));

/* ---------- عرض الصنف ---------- */
// عزل اتجاه النص: يمنع تبعثر الكلمات اللاتينية والأرقام داخل النص العربي
const iso = x => '\u2068' + x + '\u2069';
function specText(it) {
  const c = byId('item_categories', it.category_id);
  return (c?.fields || []).map(f => { const x = it.specs?.[f.k]; return x === undefined || x === '' ? '' : iso(x + (f.u ? ' ' + f.u : '')); }).filter(Boolean).join(' · ');
}
const itemName = it => it ? iso([it.brand, it.model].filter(Boolean).join(' ')) : '—';
const itemTitle = it => it ? itemName(it) + (specText(it) ? ' — ' + specText(it) : '') : '—';
const qn = q => (Math.round(q * 100) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 });
function fmtQty(it, q) {
  let s = qn(q) + ' ' + (it?.unit || '');
  const big = (it?.units || []).filter(u => u.f > 1).sort((a, b) => b.f - a.f)[0];
  if (big && Math.abs(q) >= big.f) s += ` (${qn(q / big.f)} ${big.n})`;
  return s;
}
const toBase = (it, q, unit) => { const u = (it.units || []).find(x => x.n === unit); return u ? q * u.f : q; };

/* ---------- الأرصدة والتكلفة ---------- */
const stockMap = () => memo('stockMap', () => {
  const m = new Map();
  for (const x of D('stock_moves')) { const a = x.item_id + '|' + x.location_id, b = x.item_id + '|'; m.set(a, (m.get(a) || 0) + x.qty); m.set(b, (m.get(b) || 0) + x.qty); }
  return m;
});
const stock = (itemId, loc) => stockMap().get(itemId + '|' + (loc || '')) || 0;
const inTransit = itemId => D('stock_transfers').filter(t => t.status === 'sent').reduce((s, t) => s + t.lines.filter(l => l.item_id === itemId).reduce((a, l) => a + l.qty, 0), 0);
function avgCost(itemId) { return memo('ac:' + itemId, () => avgCost_(itemId)); }
function avgCost_(itemId) {
  const ms = D('stock_moves').filter(m => m.item_id === itemId && m.qty > 0 && m.cost_usd > 0);
  const q = ms.reduce((s, m) => s + m.qty, 0);
  return q ? ms.reduce((s, m) => s + m.qty * m.cost_usd, 0) / q : null;
}
function priceSDG(usd) {
  const r = rateFor(today()); if (!r || !(usd > 0)) return null;
  const raw = usd * r.rate, set = settings().round || 1;
  // التقريب يتناسب مع السعر حتى لا يُضخّم أسعار الأصناف الرخيصة (متر كابل مثلاً)
  const step = raw < 10000 ? Math.min(set, 100) : raw < 100000 ? Math.min(set, 500) : set;
  return Math.ceil(raw / step) * step;
}
const low = (it, loc) => it.min_qty > 0 && stock(it.id, loc) <= it.min_qty;
async function addStock(b) { return add('stock_moves', b, 'stock:' + b.type); }
function nextCode(cat) {
  const n = D('items').filter(i => i.category_id === cat.id).length + 1;
  let code; let k = n;
  do { code = (cat.prefix || 'ITM') + '-' + String(k++).padStart(4, '0'); } while (D('items').some(i => i.code === code));
  return code;
}
// الترقيم لكل جهاز برمز مستقل (A، B…) حتى لا يتكرر الرقم بين جهازين يعملان بدون إنترنت
const nextNo = (store, p) => p + '-' + devLetter() + String(D(store).filter(x => x.device_id === S.device).length + 1).padStart(4, '0');

/* ---------- شريط التبويبات الفرعية ---------- */
function seg(key, opts) {
  const cur = S.sub[key];
  return `<div class="seg">${opts.map(([k, n, badge]) => `<button class="${cur === k ? 'on' : ''}" onclick="App.sub('${key}','${k}')">${n}${badge ? ` <span class="badge">${badge}</span>` : ''}</button>`).join('')}</div>`;
}

/* ---------- واجهة المخزون ---------- */
function vStock() {
  const L = S.loc;
  const incoming = D('stock_transfers').filter(t => t.status === 'sent' && t.to_id === L).length;
  const waiting = D('purchase_orders').filter(o => o.status === 'ordered' && o.location_id === L).length;
  if (!isMgr() && S.sub.stock === 'purchases') S.sub.stock = 'items';
  const sub = S.sub.stock || (S.sub.stock = 'items');
  return head('المخزون') + seg('stock', [['items', 'الأصناف'], ...(isMgr() ? [['purchases', 'المشتريات', waiting || '']] : []), ['transfers', 'التحويل', incoming || ''], ['counts', 'الجرد'], ['moves', 'الحركات']])
    + { items: vItems, purchases: vPurchases, transfers: vTransfers, counts: vCounts, moves: vStockMoves }[sub]();
}
function vItems() {
  const f = S.f.items || (S.f.items = { q: '', cat: '', low: false });
  return `<div class="toolbar"><button class="btn pri" onclick="App.receiveForm()">${icon('down')} استلام</button><button class="btn" onclick="App.transferStockForm()">${icon('swap')} تحويل</button>${isMgr() ? `<button class="btn" onclick="App.itemForm()">${icon('plus')} صنف</button><button class="btn" onclick="App.bulkPriceForm()">${icon('tag')} تحديث الأسعار</button>` : ''}</div>`
    + searchBox(f.q, `id="iq" oninput="App.iFilter('q',this.value)"`, 'ماركة أو موديل أو كود أو مواصفة مثل 580')
    + `<div class="chips">${[['', 'الكل']].concat(icats().map(c => [c.id, c.name])).map(([id, n]) => `<button class="fchip ${f.cat === id ? 'on' : ''}" onclick="App.iFilter('cat','${id}')">${esc(n)}</button>`).join('')}
      <button class="fchip ${f.low ? 'on warnc' : ''}" onclick="App.iFilter('low',${!f.low})">النواقص فقط</button></div>
    <div id="ilist">${itemList()}</div>`;
}
function itemList() {
  const f = S.f.items, L = S.loc, q = f.q.trim().toLowerCase();
  if (!items().length) return emptyState('لا توجد أصناف بعد.' + (isMgr() ? ' أضف صنفاً، ثم سجّل رصيده الافتتاحي من «استلام».' : ''), 'box');
  const xs = items().filter(it => (!f.cat || it.category_id === f.cat) && (!f.low || low(it, L)) &&
    (!q || [it.code, it.brand, it.model, specText(it), byId('item_categories', it.category_id)?.name].join(' ').toLowerCase().includes(q)))
    .sort((a, b) => itemTitle(a).localeCompare(itemTitle(b), 'ar'));
  if (!xs.length) return emptyState('لا توجد نتائج', 'search');
  return icats().filter(c => xs.some(i => i.category_id === c.id)).map(c => {
    const cs = xs.filter(i => i.category_id === c.id);
    return sect(esc(c.name), cs.length + ' صنف') + list(cs.map(it => {
      const here = stock(it.id, L), all = stock(it.id), p = priceSDG(it.retail_usd), lw = low(it, L);
      return cell({ icon: CATICON[c.name] || 'box', tint: CATTINT[c.name] || 'var(--blue)', title: esc(itemName(it)),
        sub: [esc(specText(it)), p ? fmt(p, 'SDG') : 'بلا سعر'].filter(Boolean).join(' · '),
        end: qn(here), endSub: lw ? 'تحت حد الطلب' : esc(it.unit) + (all !== here ? ' · الكل ' + qn(all) : ''), endCls: lw ? 'neg' : '', onclick: `App.itemView('${it.id}')` });
    }));
  }).join('');
}

/* ---------- نموذج الصنف ---------- */
function itemForm(id, catId) {
  if (!isMgr()) return;
  const it = id ? byId('items', id) : null;
  const cid = catId || it?.category_id || S.f.items?.cat || icats()[0]?.id;
  const c = byId('item_categories', cid);
  modal(it ? 'تعديل صنف' : 'صنف جديد', `
    <label>التصنيف</label><select id="i_c" ${it ? 'disabled' : ''} onchange="App.itemForm(null,this.value)">${icats().map(x => `<option value="${x.id}" ${x.id === cid ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>
    <div class="f2"><div><label>الماركة</label><input id="i_b" value="${esc(it?.brand || '')}" placeholder="Jinko"></div>
    <div><label>الموديل</label><input id="i_m" value="${esc(it?.model || '')}" placeholder="Tiger Neo"></div></div>
    ${(c?.fields || []).length ? `<div class="f2">${c.fields.map(f => `<div><label>${esc(f.n)}${f.u ? ' (' + esc(f.u) + ')' : ''}</label>${f.t === 'opt'
      ? `<select id="sp_${f.k}"><option value=""></option>${f.o.map(o => `<option ${it?.specs?.[f.k] === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`
      : `<input id="sp_${f.k}" inputmode="decimal" value="${esc(it?.specs?.[f.k] ?? '')}">`}</div>`).join('')}</div>` : ''}
    <p class="muted">الوحدة: ${esc(c?.unit)}${(c?.units || []).map(u => ` · ${esc(u.n)} = ${u.f} ${esc(c.unit)}`).join('')}</p>
    <div class="f2"><div><label>سعر القطاعي ($)</label><input id="i_r" inputmode="decimal" value="${it?.retail_usd ?? ''}" oninput="App.iPrev()"></div>
    <div><label>سعر الجملة ($)</label><input id="i_w" inputmode="decimal" value="${it?.wholesale_usd ?? ''}" oninput="App.iPrev()"></div></div>
    <div id="i_prev" class="muted"></div>
    <div class="f2"><div><label>حد الطلب (تنبيه عند النقص)</label><input id="i_min" inputmode="decimal" value="${it?.min_qty ?? ''}"></div>
    <div><label>الكود</label><input value="${esc(it?.code || nextCode(c))}" disabled></div></div>
    <label>ملاحظة</label><input id="i_n" value="${esc(it?.note || '')}">
    ${it ? `<label><input type="checkbox" id="i_a" style="width:auto" ${it.active === false ? '' : 'checked'}> صنف نشط</label>` : ''}`,
  async () => {
    const brand = v('i_b').trim(), model = v('i_m').trim();
    if (!brand && !model) return mErr('اكتب الماركة أو الموديل');
    const specs = {};
    for (const f of c.fields || []) { const x = v('sp_' + f.k).trim(); if (x) specs[f.k] = f.t === 'num' ? (isNaN(num(x)) ? x : num(x)) : x; }
    const r = num(v('i_r')), w = num(v('i_w')), mn = num(v('i_min'));
    if (v('i_r') && !(r > 0)) return mErr('سعر القطاعي غير صحيح');
    if (v('i_w') && !(w > 0)) return mErr('سعر الجملة غير صحيح');
    if (r > 0 && w > 0 && w > r) return mErr('سعر الجملة أعلى من القطاعي');
    const dup = items().find(x => x.id !== it?.id && x.category_id === c.id && (x.brand || '').toLowerCase() === brand.toLowerCase() && (x.model || '').toLowerCase() === model.toLowerCase() && JSON.stringify(x.specs) === JSON.stringify(specs));
    if (dup) return mErr('هذا الصنف موجود بنفس المواصفات: ' + dup.code);
    const data = { brand, model, specs, retail_usd: r > 0 ? r : null, wholesale_usd: w > 0 ? w : null, min_qty: mn > 0 ? mn : 0, note: v('i_n').trim() };
    if (it) { if ($('#i_a')) data.active = $('#i_a').checked; await logPrice(it, data, 'edit'); await upd('items', it, data); }
    else await add('items', { ...data, category_id: c.id, code: nextCode(c), unit: c.unit, units: c.units || [], active: true });
    return true;
  });
  iPrev();
}
function iPrev() {
  const r = num(v('i_r')), w = num(v('i_w')), rt = rateFor(today());
  if (!$('#i_prev')) return;
  $('#i_prev').textContent = !rt ? 'أدخل سعر الصرف لعرض السعر بالجنيه' :
    [r > 0 ? 'قطاعي ' + fmt(priceSDG(r), 'SDG') : '', w > 0 ? 'جملة ' + fmt(priceSDG(w), 'SDG') : ''].filter(Boolean).join(' · ') + (r > 0 || w > 0 ? ` (بسعر صرف ${fmt(rt.rate, 'SDG')})` : '');
}
function itemView(id) {
  const it = byId('items', id), c = byId('item_categories', it.category_id), ac = avgCost(id);
  const moves = D('stock_moves').filter(m => m.item_id === id).sort((a, b) => a.created_at < b.created_at ? 1 : -1).slice(0, 15);
  const tr = inTransit(id);
  modal(itemName(it), `<p class="muted" style="margin:0 4px 10px">${esc(c?.name)} · ${esc(iso(it.code))}${specText(it) ? ' · ' + esc(specText(it)) : ''}</p>
    ${tiles([['قطاعي', priceSDG(it.retail_usd) ? fmt(priceSDG(it.retail_usd), 'SDG') : '—', isMgr() && it.retail_usd ? fmt(it.retail_usd, 'USD') : ''],
      ['جملة', priceSDG(it.wholesale_usd) ? fmt(priceSDG(it.wholesale_usd), 'SDG') : '—', isMgr() && it.wholesale_usd ? fmt(it.wholesale_usd, 'USD') : ''],
      ...(isMgr() ? [['متوسط التكلفة', ac ? fmt(ac, 'USD') : '—', ac && it.retail_usd ? 'هامش القطاعي ' + Math.round((it.retail_usd - ac) / it.retail_usd * 100) + '%' : '']] : []),
      ['الإجمالي', qn(stock(id) + tr) + ' ' + esc(it.unit), it.min_qty ? 'حد الطلب ' + qn(it.min_qty) : '']])}
    ${sect('الرصيد حسب الموقع')}${list(locs().map(l => cell({ icon: l.type === 'warehouse' ? 'box' : 'store', tint: l.id === S.loc ? 'var(--blue)' : '#8E8E93', title: esc(l.name) + (l.id === S.loc ? ' · هنا' : ''),
      end: qn(stock(id, l.id)), endSub: low(it, l.id) ? 'تحت حد الطلب' : esc(it.unit), endCls: low(it, l.id) ? 'neg' : '' })).concat(tr ? [cell({ icon: 'truck', tint: 'var(--orange)', title: 'في الطريق بين المواقع', end: qn(tr), endSub: esc(it.unit) })] : []))}
    ${it.note ? `<div class="card">${esc(it.note)}</div>` : ''}
    ${sect('آخر الحركات')}${moves.length ? list(moves.map(m => cell({ icon: m.qty >= 0 ? 'down' : 'up', tint: m.qty >= 0 ? 'var(--green)' : 'var(--red)', title: SMT[m.type] || m.type,
      sub: esc(locName(m.location_id)) + ' · ' + dayLabel(m.date), end: (m.qty > 0 ? '+' : '') + qn(m.qty), endCls: m.qty >= 0 ? 'pos' : 'neg' }))) : emptyState('لا توجد حركات', 'list')}
    ${isMgr() ? priceLogHTML(id) : ''}
    ${isMgr() ? `<button class="btn pri" style="width:100%" onclick="App.itemForm('${id}')">تعديل الصنف</button>` : ''}`);
}

/* ---------- محرر البنود (للاستلام والتحويل) ---------- */
function itemOptions(sel) {
  return `<option value="">اختر الصنف…</option>` + icats().map(c => {
    const xs = items().filter(i => i.category_id === c.id);
    return xs.length ? `<optgroup label="${esc(c.name)}">${xs.map(i => `<option value="${i.id}" ${i.id === sel ? 'selected' : ''}>${esc(itemTitle(i))}</option>`).join('')}</optgroup>` : '';
  }).join('');
}
function linesEditor() {
  const kind = S.lk, L = S.loc;
  return S.lines.map((l, i) => {
    const it = byId('items', l.item_id);
    const avail = it ? stock(it.id, L) : null;
    return `<div class="line">
      <div class="row"><select class="sp" onchange="App.lSet(${i},'item_id',this.value,true)">${itemOptions(l.item_id)}</select>
        ${S.lines.length > 1 ? `<button class="btn sm bad" onclick="App.lDel(${i})">حذف</button>` : ''}</div>
      <div class="row" style="margin-top:6px">
        <input class="sp" inputmode="decimal" placeholder="الكمية" value="${esc(l.qty)}" oninput="App.lSet(${i},'qty',this.value)" style="min-width:90px">
        <select style="width:auto" onchange="App.lSet(${i},'unit',this.value,true)">${it ? [it.unit].concat((it.units || []).map(u => u.n)).map(u => `<option ${l.unit === u ? 'selected' : ''}>${esc(u)}</option>`).join('') : '<option></option>'}</select>
        ${(kind === 'receive' && isMgr()) || kind === 'po' ? `<input class="sp" inputmode="decimal" placeholder="${kind === 'po' ? 'سعر الوحدة ' + (S.poCur === 'SDG' ? 'ج' : '$') : 'تكلفة الوحدة $'}" value="${esc(l.cost)}" oninput="App.lSet(${i},'cost',this.value)" style="min-width:110px">` : ''}
      </div>
      ${it ? `<div class="muted">الرصيد هنا: ${fmtQty(it, avail)}${kind === 'receive' && isMgr() && avgCost(it.id) ? ' · متوسط التكلفة ' + fmt(avgCost(it.id), 'USD') + ' / ' + esc(it.unit) : ''}</div>` : ''}
    </div>`;
  }).join('') + `<button class="btn sm" onclick="App.lAdd()">+ بند آخر</button>`;
}
function readLines(needCost) {
  const out = [];
  for (const l of S.lines) {
    if (!l.item_id && !l.qty) continue;
    const it = byId('items', l.item_id);
    if (!it) return mErr('اختر الصنف في كل البنود');
    const q = num(l.qty); if (!(q > 0)) return mErr('كمية غير صحيحة في: ' + itemTitle(it));
    const base = toBase(it, q, l.unit || it.unit);
    let cost = null;
    if (needCost && l.cost !== '') { const c = num(l.cost); if (!(c > 0)) return mErr('تكلفة غير صحيحة في: ' + itemTitle(it)); cost = c / (base / q); }
    out.push({ item_id: it.id, qty: base, cost_usd: cost, uqty: q, unit: l.unit || it.unit, uprice: l.cost !== '' ? num(l.cost) : null });
  }
  if (!out.length) return mErr('أضف بنداً واحداً على الأقل');
  const ids = out.map(x => x.item_id); if (new Set(ids).size !== ids.length) return mErr('الصنف مكرر في أكثر من بند. اجمعه في بند واحد.');
  return out;
}
const newLines = kind => { S.lk = kind; S.lines = [{ item_id: '', qty: '', unit: '', cost: '' }]; };

/* ---------- الاستلام ---------- */
function receiveForm() {
  if (!items().length) return note('أضف الأصناف أولاً');
  newLines('receive');
  const L = S.loc;
  modal('استلام بضاعة — ' + locName(L), `
    <div class="f2"><div><label>التاريخ</label><input id="r_dt" type="date" value="${today()}" max="${today()}"></div>
    <div><label>المصدر / المورد</label><input id="r_src" placeholder="مثلاً: الوكيل - الخرطوم"></div></div>
    ${isMgr() ? `<label><input type="checkbox" id="r_op" style="width:auto"> رصيد افتتاحي (بضاعة موجودة قبل بدء النظام)</label>` : ''}
    <label>البنود</label><div id="lines">${linesEditor()}</div>
    ${isMgr() ? '<p class="muted">تكلفة الوحدة بالدولار تُحسب منها متوسط التكلفة والهامش. التكلفة الواصلة للمستورد تأتي مع وحدة المشتريات.</p>' : ''}`,
  async () => {
    const d = v('r_dt'); if (!d || d > today()) return mErr('تاريخ غير صحيح');
    const ls = readLines(isMgr()); if (!ls) return false;
    const type = $('#r_op')?.checked ? 'opening' : 'receipt';
    const ref = uuid(), src = v('r_src').trim();
    for (const l of ls) await addStock({ item_id: l.item_id, location_id: L, date: d, qty: l.qty, cost_usd: l.cost_usd, type, ref_id: ref, note: src });
    note('تم استلام ' + ls.length + ' صنف'); return true;
  }, 'تأكيد الاستلام');
}

/* ---------- التحويلات ---------- */
function transferStockForm() {
  if (!items().length) return note('أضف الأصناف أولاً');
  newLines('transfer');
  const L = S.loc, dests = locs().filter(l => l.id !== L);
  modal('تحويل بضاعة من ' + locName(L), `
    <label>إلى</label><select id="x_to">${dests.map(l => `<option value="${l.id}">${esc(l.name)}</option>`).join('')}</select>
    <label>البنود</label><div id="lines">${linesEditor()}</div>
    <label>ملاحظة</label><input id="x_n" placeholder="مثلاً: مع السائق عثمان">
    <p class="muted">تخرج البضاعة من رصيدك فوراً، وتدخل رصيد الموقع الآخر عندما يؤكد استلامها.</p>`,
  async () => {
    const to = v('x_to'); if (!to) return mErr('اختر الموقع');
    const ls = readLines(false); if (!ls) return false;
    const short = ls.filter(l => stock(l.item_id, L) < l.qty);
    if (short.length && !(await ask('الكمية أكبر من الرصيد في: ' + short.map(l => itemTitle(byId('items', l.item_id))).join('، ') + '. هل تريد المتابعة؟'))) return false;
    const t = await add('stock_transfers', { no: nextNo('stock_transfers', 'TR'), from_id: L, to_id: to, date: today(), lines: ls.map(l => ({ item_id: l.item_id, qty: l.qty })), status: 'sent', sent_by: S.user.id, note: v('x_n').trim() });
    for (const l of ls) await addStock({ item_id: l.item_id, location_id: L, date: today(), qty: -l.qty, type: 'transfer_out', ref_id: t.id, note: t.no + ' إلى ' + locName(to) });
    note('أُرسل التحويل ' + t.no); return true;
  }, 'إرسال التحويل');
}
function vTransfers() {
  const L = S.loc;
  const xs = D('stock_transfers').filter(t => isMgr() && S.f.trAll ? true : (t.from_id === L || t.to_id === L)).sort((a, b) => a.created_at < b.created_at ? 1 : -1).slice(0, 150);
  const st = { sent: ['في الطريق', 'var(--orange)'], received: ['مُستلم', 'var(--green)'], cancelled: ['ملغي', 'var(--label3)'] };
  return `<div class="toolbar"><button class="btn pri" onclick="App.transferStockForm()">${icon('swap')} تحويل جديد</button>
      ${isMgr() ? `<button class="btn ${S.f.trAll ? 'pri' : ''}" onclick="S.f.trAll=!S.f.trAll;render()">كل المواقع</button>` : ''}</div>`
    + (xs.length ? list(xs.map(t => cell({ icon: 'truck', tint: st[t.status][1], title: esc(locName(t.from_id)) + ' ← ' + esc(locName(t.to_id)),
        sub: `${esc(iso(t.no))} · ${dayLabel(t.date)} · ${t.lines.length} صنف${t.shortage ? (t.short_status === 'open' ? ' · <b class="neg">نقص مفتوح</b>' : ' · نقص مُسوّى') : ''}`, end: st[t.status][0],
        endCls: t.status === 'sent' ? '' : t.status === 'received' ? 'pos' : '', dim: t.status === 'cancelled', onclick: `App.transferView('${t.id}')` })))
      : emptyState('لا توجد تحويلات', 'truck'));
}
function transferView(id) {
  const t = byId('stock_transfers', id), L = S.loc;
  const st = { sent: '<span class="chip warn">في الطريق</span>', received: '<span class="chip ok">مُستلم</span>', cancelled: '<span class="chip">ملغي</span>' };
  modal(t.no, `<div class="card"><div class="kv"><span>من</span><b>${esc(locName(t.from_id))}</b></div><div class="kv"><span>إلى</span><b>${esc(locName(t.to_id))}</b></div>
      <div class="kv"><span>الحالة</span>${st[t.status]}</div><div class="kv"><span>أرسله</span><b>${esc(userName(t.sent_by))} · ${t.date}</b></div>
      ${t.received_by ? `<div class="kv"><span>استلمه</span><b>${esc(userName(t.received_by))}</b></div>` : ''}${t.note ? `<div class="kv"><span>ملاحظة</span><b>${esc(t.note)}</b></div>` : ''}</div>
    ${sect('البنود')}${list(t.lines.map((l, i) => { const it = byId('items', l.item_id), r = t.recv?.[i];
      const sh = r != null && r < l.qty;
      return cell({ title: esc(itemTitle(it)), sub: sh ? `أُرسل ${qn(l.qty)} · وصل ${qn(r)}` : '', end: sh ? 'ناقص ' + qn(l.qty - r) + ' ' + esc(it?.unit || '') : qn(l.qty) + ' ' + esc(it?.unit || ''), endCls: sh ? 'neg' : '' }); }))}
    ${t.shortage ? shortCard(t) : t.recv_note ? `<div class="banner"><div class="sp">${esc(t.recv_note)}</div></div>` : ''}${t.cancel_reason ? `<div class="banner bad"><div class="sp">${esc(t.cancel_reason)}</div></div>` : ''}
    ${t.status === 'sent' ? `<div class="toolbar">${t.to_id === L || isMgr() ? `<button class="btn pri" onclick="App.receiveTransfer('${t.id}')">تأكيد الاستلام</button>` : ''}${isMgr() ? `<button class="btn bad" onclick="App.close();App.cancelTransfer('${t.id}')">إلغاء التحويل</button>` : ''}</div>` : ''}`);
}
function receiveTransfer(id) {
  const t = byId('stock_transfers', id);
  modal('استلام ' + t.no + ' في ' + locName(t.to_id), `<p class="muted">عدّل الكمية إذا وصل أقل مما أُرسل.</p>
    ${t.lines.map((l, i) => { const it = byId('items', l.item_id); return `<div class="line"><div>${esc(itemTitle(it))}</div>
      <div class="row" style="margin-top:6px"><span class="muted">أُرسل ${fmtQty(it, l.qty)} · وصل</span><input id="rv_${i}" class="sp" inputmode="decimal" value="${l.qty}" oninput="App.rvCalc(${i},${l.qty})"><span>${esc(it.unit)}</span></div><div id="rvs_${i}" class="neg" style="font-size:14px;font-weight:600"></div></div>`; }).join('')}
    <label>سبب النقص (مطلوب فقط إذا وصل أقل)</label><input id="rv_n" placeholder="مثال: كرتونة ناقصة، أو لوح مكسور في الطريق">`,
  async () => {
    if (t.status !== 'sent') return mErr('هذا التحويل لم يعد مفتوحاً');
    const recv = t.lines.map((l, i) => num(v('rv_' + i)));
    if (recv.some((r, i) => isNaN(r) || r < 0 || r > t.lines[i].qty)) return mErr('الكمية الواصلة يجب أن تكون بين صفر والكمية المرسلة');
    const shortage = recv.some((r, i) => r !== t.lines[i].qty);
    const n = v('rv_n').trim(); if (shortage && !n) return mErr('اكتب سبب النقص');
    for (let i = 0; i < t.lines.length; i++) if (recv[i] > 0)
      await addStock({ item_id: t.lines[i].item_id, location_id: t.to_id, date: today(), qty: recv[i], type: 'transfer_in', ref_id: t.id, note: t.no + ' من ' + locName(t.from_id) });
    await upd('stock_transfers', t, { status: 'received', recv, recv_note: n, received_by: S.user.id, received_at: new Date().toISOString(), shortage, short_status: shortage ? 'open' : null }, 'receive');
    note(shortage ? 'تم الاستلام مع تسجيل النقص' : 'تم الاستلام'); return true;
  }, 'تأكيد الاستلام');
}
async function cancelTransfer(id) {
  const t = byId('stock_transfers', id); if (!isMgr() || t.status !== 'sent') return;
  const reason = await askText('سبب إلغاء التحويل ' + t.no + ':'); if (!reason) return;
  for (const l of t.lines) await addStock({ item_id: l.item_id, location_id: t.from_id, date: today(), qty: l.qty, type: 'transfer_cancel', ref_id: t.id, note: 'إلغاء ' + t.no + ': ' + reason });
  await upd('stock_transfers', t, { status: 'cancelled', cancel_reason: reason, cancelled_by: S.user.id }, 'cancel');
  render();
}

/* ---------- نقص التحويلات ---------- */
const SHRES = { found: 'وُجد واستُكمل في الفرع', back: 'رجع إلى المُرسِل', loss: 'شُطب كفاقد' };
function shortLines(t) { return t.lines.map((l, i) => ({ ...l, i, miss: l.qty - (t.recv?.[i] ?? l.qty) })).filter(x => x.miss > 0); }
function shortValue(t) { return shortLines(t).reduce((s_, x) => s_ + x.miss * (avgCost(x.item_id) || 0), 0); }
function openShorts(L) { return D('stock_transfers').filter(t => t.shortage && t.short_status === 'open' && (!L || t.to_id === L || t.from_id === L)); }
function shortCard(t) {
  const val = shortValue(t), open = t.short_status === 'open';
  return `<div class="banner ${open ? 'bad' : ''}"><div class="sp"><b>${open ? 'نقص لم يُسوَّ بعد' : 'تمت تسوية النقص: ' + SHRES[t.short_res?.kind]}</b><br>
      سبب النقص حسب المستلم: ${esc(t.recv_note || '—')}${val && isMgr() ? `<br>قيمته بالتكلفة: ${fmt(val, 'USD')}` : ''}
      ${!open && t.short_res ? `<br>${esc(userName(t.short_res.by))} · ${String(t.short_res.at).slice(0, 10)}${t.short_res.note ? ' · ' + esc(t.short_res.note) : ''}` : ''}</div></div>
    ${open && isMgr() ? `${sect('تسوية النقص')}<p class="muted">الكمية الناقصة خرجت من ${esc(locName(t.from_id))} ولم تدخل ${esc(locName(t.to_id))}، فهي الآن خارج أي رصيد حتى تقرر مصيرها.</p>
      ${list([cell({ icon: 'check', tint: 'var(--green)', title: 'وُجدت البضاعة', sub: 'تُضاف إلى رصيد ' + esc(locName(t.to_id)), onclick: `App.shortRes('${t.id}','found')` }),
        cell({ icon: 'undo', tint: 'var(--blue)', title: 'رجعت إلى المُرسِل', sub: 'تُعاد إلى رصيد ' + esc(locName(t.from_id)), onclick: `App.shortRes('${t.id}','back')` }),
        cell({ icon: 'alert', tint: 'var(--red)', title: 'شطب كفاقد', sub: 'تُسجَّل خسارة' + (val && isMgr() ? ' بقيمة ' + fmt(val, 'USD') : '') + ' في التقارير', onclick: `App.shortRes('${t.id}','loss')` })])}` : ''}`;
}
async function shortRes(id, kind) {
  const t = byId('stock_transfers', id); if (!isMgr() || t.short_status !== 'open') return;
  let nt = '';
  if (kind === 'loss') { nt = await askText('سبب الشطب، ومن يتحمّل الفاقد إن وُجد:'); if (!nt) return; }
  else if (!(await ask(kind === 'found' ? 'إضافة الكمية الناقصة إلى رصيد ' + locName(t.to_id) + '؟' : 'إعادة الكمية الناقصة إلى رصيد ' + locName(t.from_id) + '؟'))) return;
  const xs = shortLines(t), to = kind === 'back' ? t.from_id : t.to_id;
  if (kind !== 'loss') for (const x of xs) await addStock({ item_id: x.item_id, location_id: to, date: today(), qty: x.miss, type: kind === 'back' ? 'transfer_cancel' : 'transfer_in', ref_id: t.id, note: 'تسوية نقص ' + t.no });
  await upd('stock_transfers', t, { short_status: 'resolved', short_res: { kind, by: S.user.id, at: new Date().toISOString(), note: nt || '', value_usd: kind === 'loss' ? shortValue(t) : 0 } }, 'short_' + kind);
  App.close(); render(); note(SHRES[kind]);
}
function rvCalc(i, q) { const r = num(v('rv_' + i)), el = $('#rvs_' + i); el.textContent = !isNaN(r) && r < q ? 'ناقص ' + qn(q - r) : !isNaN(r) && r > q ? 'أكثر من المُرسَل' : ''; }

/* ---------- الجرد ---------- */
function vCounts() {
  const xs = D('stocktakes').filter(c => c.location_id === S.loc).sort((a, b) => a.created_at < b.created_at ? 1 : -1);
  return `<div class="toolbar"><button class="btn pri" onclick="App.countForm()">${icon('clipboard')} جرد جديد</button></div>`
    + (xs.length ? list(xs.map(c => { const nd = c.lines.filter(l => l.diff).length, ok = c.status === 'approved';
      return cell({ icon: 'clipboard', tint: ok ? 'var(--green)' : 'var(--orange)', title: esc(iso(c.no)) + ' · ' + (c.category_id ? esc(byId('item_categories', c.category_id)?.name) : 'كل الأصناف'),
        sub: `${dayLabel(c.date)} · ${c.lines.length} صنف · ${esc(userName(c.prepared_by))}`, end: ok ? (nd ? nd + ' فرق' : 'مطابق') : 'مسودة', endCls: ok ? (nd ? 'neg' : 'pos') : '', onclick: `App.countForm('${c.id}')` }); }))
      : emptyState('لا يوجد جرد لهذا الموقع', 'clipboard'));
}
function countForm(id) {
  const L = S.loc, c = id ? byId('stocktakes', id) : null;
  const ok = c?.status === 'approved';
  if (!c) {
    modal('جرد جديد — ' + locName(L), `<label>ما الذي ستجرده؟</label><select id="ct_c"><option value="">كل الأصناف</option>${icats().map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join('')}</select>
      <p class="muted">يُنشأ كشف بالأصناف، تعدّها فعلياً وتكتب الكمية. يُحسب الفرق عند الاعتماد مقابل رصيد النظام في تلك اللحظة.</p>`,
    async () => {
      const cat = v('ct_c') || null;
      const its = items().filter(i => !cat || i.category_id === cat);
      if (!its.length) return mErr('لا توجد أصناف');
      const n = await add('stocktakes', { no: nextNo('stocktakes', 'CNT'), location_id: L, date: today(), category_id: cat, status: 'draft', prepared_by: S.user.id, lines: its.map(i => ({ item_id: i.id, counted: '' })) });
      setTimeout(() => countForm(n.id), 0); return true;
    }, 'إنشاء الكشف');
    return;
  }
  modal(c.no + ' — ' + locName(c.location_id), `
    <div class="muted" style="margin-bottom:8px">${c.date} · ${ok ? 'معتمد بواسطة ' + esc(userName(c.approved_by)) : 'مسودة'}</div>
    ${c.lines.map((l, i) => { const it = byId('items', l.item_id); const sys = ok ? l.system : stock(l.item_id, c.location_id); const df = ok ? l.diff : (l.counted === '' ? null : l.counted - sys); return `<div class="line">
      <div class="row"><span class="sp">${esc(itemTitle(it))}</span><span class="muted">النظام: ${qn(sys)} ${esc(it.unit)}</span></div>
      <div class="row" style="margin-top:6px"><span class="muted">الفعلي</span>${ok ? `<b>${qn(l.counted)}</b>` : `<input id="cn_${i}" class="sp" inputmode="decimal" value="${l.counted}" oninput="App.cnDiff(${i},${sys})">`}
      <b id="cnd_${i}" style="min-width:70px;direction:ltr" class="${df ? 'neg' : 'pos'}">${df == null ? '' : (df > 0 ? '+' : '') + qn(df)}</b></div></div>`; }).join('')}
    ${ok ? (c.note ? `<p><b>ملاحظة:</b> ${esc(c.note)}</p>` : '') + (isMgr() && c.value_usd ? `<p>قيمة الفروقات: <b class="${c.value_usd < 0 ? 'neg' : 'pos'}">${fmt(c.value_usd, 'USD')}</b></p>` : '') :
      `<label>ملاحظة</label><input id="cn_note" value="${esc(c.note || '')}">
      <div class="row" style="margin-top:12px"><button class="btn sp" onclick="App.saveCount('${c.id}',false)">حفظ المسودة</button>${isMgr() ? `<button class="btn pri sp" onclick="App.saveCount('${c.id}',true)">اعتماد وتسوية الأرصدة</button>` : ''}</div>
      ${isMgr() ? '' : '<p class="muted">الاعتماد للمدير.</p>'}`}`);
}
function cnDiff(i, sys) {
  const x = num(v('cn_' + i)), el = $('#cnd_' + i);
  if (isNaN(x)) { el.textContent = ''; return; }
  const d = x - sys; el.textContent = (d > 0 ? '+' : '') + qn(d); el.className = d ? 'neg' : 'pos';
}
async function saveCount(id, approve) {
  const c = byId('stocktakes', id); if (c.status === 'approved') return;
  const lines = c.lines.map((l, i) => { const x = num(v('cn_' + i)); return { item_id: l.item_id, counted: isNaN(x) ? '' : x }; });
  if (lines.some(l => l.counted !== '' && l.counted < 0)) return mErr('كمية سالبة');
  const cnote = v('cn_note').trim();
  if (approve) {
    const done = lines.filter(l => l.counted !== '');
    if (!done.length) return mErr('لم تُدخل أي كمية');
    if (done.length < lines.length && !(await ask(`لم تُعدّ ${lines.length - done.length} أصناف. ستُعتمد المعدودة فقط. متابعة؟`))) return;
    let val = 0;
    for (const l of lines) {
      if (l.counted === '') continue;
      l.system = stock(l.item_id, c.location_id); l.diff = Math.round((l.counted - l.system) * 100) / 100;
      if (l.diff) {
        await addStock({ item_id: l.item_id, location_id: c.location_id, date: today(), qty: l.diff, type: 'count_adjust', ref_id: c.id, note: c.no + (cnote ? ' — ' + cnote : '') });
        val += l.diff * (avgCost(l.item_id) || 0);
      }
    }
    await upd('stocktakes', c, { lines: lines.filter(l => l.counted !== ''), note: cnote, status: 'approved', approved_by: S.user.id, approved_at: new Date().toISOString(), value_usd: Math.round(val * 100) / 100 }, 'approve');
    note('اعتُمد الجرد وسُوّيت الأرصدة');
  } else { await upd('stocktakes', c, { lines, note: cnote }); note('حُفظت المسودة'); }
  App.close(); render();
}

/* ---------- سجل الحركات ---------- */
function vStockMoves() {
  const L = S.loc, f = S.f.sm || (S.f.sm = { type: '' });
  const ms = D('stock_moves').filter(m => m.location_id === L && (!f.type || m.type === f.type)).sort((a, b) => a.created_at < b.created_at ? 1 : -1).slice(0, 200);
  return chipRow([['', 'الكل']].concat(Object.entries(SMT)), f.type, k => `S.f.sm.type='${k}';render()`)
    + (ms.length ? list(ms.map(m => { const it = byId('items', m.item_id);
      return cell({ icon: m.qty >= 0 ? 'down' : 'up', tint: m.qty >= 0 ? 'var(--green)' : 'var(--red)', title: esc(itemName(it)),
        sub: `${SMT[m.type] || m.type} · ${dayLabel(m.date)}${m.note ? ' · ' + esc(m.note) : ''}`, end: (m.qty > 0 ? '+' : '') + qn(m.qty), endSub: esc(it?.unit || '') + ' · ' + esc(userName(m.created_by)), endCls: m.qty >= 0 ? 'pos' : 'neg' }); }))
      : emptyState('لا توجد حركات', 'list'));
}

/* ---------- تقرير المخزون (للمدير) ---------- */
function stockReport(locFilter) {
  if (!isMgr()) return '';
  const r = rateFor(today());
  const rows = icats().map(c => {
    const its = items().filter(i => i.category_id === c.id);
    let val = 0, noCost = 0;
    for (const it of its) { const q = stock(it.id, locFilter === 'all' ? null : locFilter); const ac = avgCost(it.id); if (q > 0) { if (ac) val += q * ac; else noCost++; } }
    return { name: c.name, n: its.length, val, noCost };
  }).filter(x => x.n);
  const tot = rows.reduce((s, x) => s + x.val, 0);
  const lowLocs = (locFilter === 'all' ? locs() : locs().filter(l => l.id === locFilter)).map(l => ({ l, xs: items().filter(it => low(it, l.id)) })).filter(x => x.xs.length);
  return `<div class="card tw"><h3>قيمة المخزون بالتكلفة</h3>${rows.length ? `<table><tr><th>التصنيف</th><th class="n">الأصناف</th><th class="n">القيمة $</th>${r ? '<th class="n">بالجنيه اليوم</th>' : ''}</tr>
    ${rows.map(x => `<tr><td>${esc(x.name)}${x.noCost ? ` <span class="muted">(${x.noCost} بلا تكلفة)</span>` : ''}</td><td class="n">${x.n}</td><td class="n">${fmt(x.val, 'USD')}</td>${r ? `<td class="n">${fmt(x.val * r.rate, 'SDG')}</td>` : ''}</tr>`).join('')}
    <tr><th>الإجمالي</th><th></th><th class="n">${fmt(tot, 'USD')}</th>${r ? `<th class="n">${fmt(tot * r.rate, 'SDG')}</th>` : ''}</tr></table>` : '<div class="empty">لا توجد أصناف</div>'}</div>
    ${(() => { const os = openShorts(locFilter === 'all' ? null : locFilter), ls = D('stock_transfers').filter(t => t.short_res?.kind === 'loss' && (locFilter === 'all' || t.to_id === locFilter || t.from_id === locFilter));
      const lv = ls.reduce((a, t) => a + (t.short_res.value_usd || 0), 0);
      return os.length || ls.length ? `<div class="card"><h3>نقص التحويلات</h3>${os.map(t => `<div class="row" style="padding:6px 0;border-bottom:1px solid var(--line)"><a href="#" class="sp" onclick="App.transferView('${t.id}');return false">${esc(t.no)} · ${esc(locName(t.to_id))}</a><b class="neg">مفتوح · ${fmt(shortValue(t), 'USD')}</b></div>`).join('')}
        ${ls.length ? `<div class="row" style="padding-top:8px"><span class="sp">مشطوب كفاقد (${ls.length} تحويل)</span><b class="neg">${fmt(lv, 'USD')}</b></div>` : ''}</div>` : ''; })()}
    <div class="card"><h3>النواقص (عند حد الطلب أو أقل)</h3>${lowLocs.length ? lowLocs.map(({ l, xs }) => `<div style="margin-bottom:10px"><div class="row"><b class="sp">${esc(l.name)}</b><span class="chip bad">${xs.length} صنف</span></div>
      ${xs.map(it => `<div class="row" style="padding:5px 0;border-bottom:1px solid var(--line)"><span class="sp">${esc(itemTitle(it))}</span><span class="muted">الحد ${qn(it.min_qty)}</span><b class="neg">${qn(stock(it.id, l.id))}</b></div>`).join('')}</div>`).join('') : '<div class="empty">لا توجد نواقص</div>'}</div>`;
}

/* ---------- إعدادات المخزون ---------- */
function stockSettings() {
  const st = settings();
  return `<div class="card"><h3>تقريب أسعار البيع بالجنيه</h3>
    <select onchange="App.setRound(this.value)">${[1, 100, 500, 1000, 5000].map(x => `<option value="${x}" ${st.round == x ? 'selected' : ''}>${x === 1 ? 'بدون تقريب' : 'لأعلى ' + x.toLocaleString('en-US') + ' جنيه'}</option>`).join('')}</select>
    <p class="muted">السعر بالجنيه = السعر بالدولار × سعر صرف اليوم، ثم يُقرَّب لأعلى.</p></div>
  ${sect('تصنيفات الأصناف', `<a href="#" onclick="App.icatForm();return false">+ تصنيف</a>`)}
  ${list(D('item_categories').slice().sort((a, b) => a.order - b.order).map(c => cell({ icon: CATICON[c.name] || 'tag', tint: CATTINT[c.name] || 'var(--indigo)', title: esc(c.name),
    sub: esc(c.prefix) + ' · ' + esc(c.unit) + ' · ' + ((c.fields || []).map(f => esc(f.n)).join('، ') || 'بلا مواصفات'), dim: c.active === false, onclick: `App.icatForm('${c.id}')` })))}`;
}
function icatForm(id) {
  const c = id ? byId('item_categories', id) : null;
  const ftxt = (c?.fields || []).map(f => [f.n, f.u || '', f.t === 'opt' ? f.o.join('/') : ''].join(' | ')).join('\n');
  modal(c ? 'تعديل تصنيف' : 'تصنيف أصناف جديد', `
    <div class="f2"><div><label>الاسم</label><input id="ic_n" value="${esc(c?.name || '')}"></div><div><label>بادئة الكود</label><input id="ic_p" value="${esc(c?.prefix || '')}" placeholder="PNL" style="direction:ltr"></div></div>
    <div class="f2"><div><label>وحدة الأساس</label><input id="ic_u" value="${esc(c?.unit || 'حبة')}" ${c ? 'disabled' : ''}></div>
    <div><label>وحدة أكبر (اختياري)</label><input id="ic_bu" value="${esc((c?.units || []).map(u => u.n + '=' + u.f).join(', '))}" placeholder="لفة=100" ${c ? 'disabled' : ''}></div></div>
    <label>المواصفات — سطر لكل مواصفة: الاسم | الوحدة | خيارات مفصولة بـ /</label>
    <textarea id="ic_f" style="min-height:110px" placeholder="القدرة | واط |&#10;النوع | | Mono/Poly">${esc(ftxt)}</textarea>
    ${c ? `<label><input type="checkbox" id="ic_a" style="width:auto" ${c.active === false ? '' : 'checked'}> نشط</label><p class="muted">الوحدة لا تتغير بعد الإنشاء حتى لا تختل الأرصدة.</p>` : ''}`,
  async () => {
    const n = v('ic_n').trim(), p = v('ic_p').trim().toUpperCase();
    if (!n) return mErr('اكتب الاسم');
    const fields = v('ic_f').split('\n').map(x => x.trim()).filter(Boolean).map((line, i) => {
      const [fn, fu, fo] = line.split('|').map(s => (s || '').trim());
      const old = (c?.fields || []).find(f => f.n === fn);
      return { k: old?.k || 'f' + Date.now().toString(36) + i, n: fn, u: fu || '', t: fo ? 'opt' : 'num', o: fo ? fo.split('/').map(s => s.trim()).filter(Boolean) : undefined };
    }).filter(f => f.n);
    if (c) { const data = { name: n, prefix: p || c.prefix, fields }; if ($('#ic_a')) data.active = $('#ic_a').checked; await upd('item_categories', c, data); }
    else {
      const units = v('ic_bu').split(',').map(s => s.trim()).filter(Boolean).map(s => { const [un, f] = s.split('='); return { n: un.trim(), f: num(f) }; }).filter(u => u.n && u.f > 1);
      await add('item_categories', { name: n, prefix: p || 'ITM', unit: v('ic_u').trim() || 'حبة', units, fields, order: D('item_categories').length, active: true });
    }
    return true;
  });
}

