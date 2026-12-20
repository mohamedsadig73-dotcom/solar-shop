'use strict';
/* ===================== البيانات التجريبية ===================== */
async function wipeAll(keepCloud) {
  const dev = byId('meta', 'device'), cl = keepCloud ? byId('meta', 'cloud') : null;
  for (const s of STORES) { if (!S.mem) await idbClear(s); S.d[s] = []; }
  if (dev) await put('meta', dev, true);
  if (cl) await put('meta', { ...cl, cursor: 0 }, true);
}
async function seedDemo() {
  await wipeAll();
  // مولد أرقام ثابت: نفس البيانات في كل مرة
  let seed = 20261217;
  const rnd = () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  const pick = a => a[Math.floor(rnd() * a.length)];
  const day = k => { const x = new Date(); x.setDate(x.getDate() + k); return dstr(x); };
  let ts = '', hr = 8;
  const at = (d, h) => { hr = h; ts = d + 'T' + pad(h) + ':' + pad(ri(0, 59)) + ':' + pad(ri(0, 59)) + '.000Z'; };
  const tick = () => { const [d, t] = ts.split('T'); let [h, m] = t.split(':').map(Number); m += ri(3, 25); if (m > 59) { h = Math.min(h + 1, 21); m -= 60; } ts = d + 'T' + pad(h) + ':' + pad(m) + ':' + pad(ri(0, 59)) + '.000Z'; };
  const A = async (st, b) => { tick(); const o = rec(b); const now = new Date().toISOString(); o.created_at = ts > now ? now : ts; await put(st, o); return o; };
  const mv = b => A('cash_moves', b), sm = b => A('stock_moves', b);

  /* --- المحل والإعدادات --- */
  const d0 = day(-30); at(d0, 7);
  await put('meta', { id: 'shop', name: 'زهرة المدائن للطاقة الشمسية' });
  await put('meta', { ...settings(), name_en: 'ZAHRAT ALMADAEN SOLAR', phone: '0910011455 - 0116434302', address: 'بورتسودان - المنطقة الصناعية - جوار نادي المريخ', start_no: 74 });
  await put('meta', { id: 'demo', on: true, mgr_pin: '246810', emp_pin: '1111' });
  const mgr = await A('users', { name: 'جدو', role: 'manager', location_id: null, pin: await hashPin('246810'), active: true }); S.user = mgr;
  const LN = [['الفرع 1 - المنطقة الصناعية', 'branch'], ['الفرع 2 - السوق الكبير', 'branch'], ['الفرع 3 - ديم المدينة', 'branch'], ['المخزن', 'warehouse']];
  const L = [];
  for (let i = 0; i < LN.length; i++) {
    const l = await A('locations', { name: LN[i][0], type: LN[i][1], order: i, active: true }); L.push(l);
    const ms = METHODS.filter(m => m.k === 'cash');
    for (let j = 0; j < ms.length; j++) await A('cash_accounts', { location_id: l.id, method: ms[j].k, name: ms[j].n, currency: ms[j].c, order: j, active: true });
  }
  await ensureShared();   // بنكك وفوري والتحويلات الخارجية: حسابات واحدة للمدير
  const [L1, L2, L3, WH] = L;
  const emp = {};
  for (const [n, l] of [['عمر', L1], ['ياسر', L2], ['مصطفى', L3]]) emp[l.id] = await A('users', { name: n, role: 'employee', location_id: l.id, pin: await hashPin('1111'), active: true });
  for (let i = 0; i < SEED_CATS.length; i++) await A('expense_categories', { name: SEED_CATS[i], order: i, active: true, mgr_only: MGR_CATS.includes(SEED_CATS[i]) });
  for (let i = 0; i < SEED_ITEM_CATS.length; i++) await A('item_categories', { ...SEED_ITEM_CATS[i], order: i, active: true });
  for (let k = -30; k <= 0; k++) { at(day(k), 7); await A('exchange_rates', { date: day(k), rate: Math.round((2540 + (k + 30) * 3.6) / 5) * 5 }); }
  const rateOn = d => rateFor(d).rate;
  const acc = (l, m) => SHARED_M.includes(m) ? byId('cash_accounts', 'acc-' + m) : accs(l.id).find(a => a.method === m);
  const ecat = n => D('expense_categories').find(c => c.name === n);

  /* --- الأصناف: [تصنيف، ماركة، موديل، مواصفات، قطاعي$، جملة$، تكلفة$، حد الطلب] --- */
  at(d0, 8);
  const IT = [
    ['ألواح شمسية', 'Jinko', 'Tiger Neo', { w: 580, type: 'Mono' }, 95, 88, 70, 15],
    ['ألواح شمسية', 'Longi', 'Hi-MO 6', { w: 550, type: 'Mono' }, 90, 84, 66, 15],
    ['ألواح شمسية', 'JA Solar', 'JAM72', { w: 450, type: 'Mono' }, 75, 70, 55, 10],
    ['ألواح شمسية', 'Trina', 'Vertex', { w: 600, type: 'Bifacial' }, 105, 98, 78, 6],
    ['إنفرترات', 'Growatt', 'SPF 5000 ES', { kw: 5, v: 48, type: 'هايبرد' }, 520, 490, 430, 3],
    ['إنفرترات', 'Growatt', 'SPF 3500 ES', { kw: 3.5, v: 24, type: 'هايبرد' }, 390, 365, 315, 3],
    ['إنفرترات', 'Deye', 'SUN-8K', { kw: 8, v: 48, type: 'هايبرد' }, 1350, 1290, 1150, 1],
    ['إنفرترات', 'Must', 'PV1800', { kw: 3, v: 24, type: 'أوف جريد' }, 260, 240, 200, 2],
    ['بطاريات', 'Felicity', 'LPBF48100', { chem: 'ليثيوم', v: 48, ah: 100 }, 780, 740, 650, 3],
    ['بطاريات', 'Felicity', 'LPBF24200', { chem: 'ليثيوم', v: 24, ah: 200 }, 850, 810, 700, 2],
    ['بطاريات', 'Narada', 'MPG12V200', { chem: 'جل', v: 12, ah: 200 }, 230, 215, 180, 6],
    ['بطاريات', 'Ritar', 'DG12-100', { chem: 'جل', v: 12, ah: 100 }, 125, 115, 95, 6],
    ['منظمات شحن', 'Epever', 'Tracer 6415AN', { a: 60, type: 'MPPT' }, 140, 130, 105, 2],
    ['منظمات شحن', 'Generic', 'PWM-30', { a: 30, type: 'PWM' }, 25, 22, 16, 5],
    ['كوابل', 'Elsewedy', 'PV1-F', { mm: 6, type: 'DC' }, 1.2, 1, 0.85, 200],
    ['كوابل', 'Elsewedy', 'PV1-F', { mm: 4, type: 'DC' }, 0.9, 0.75, 0.6, 200],
    ['كوابل', 'Elsewedy', 'NYY', { mm: 10, type: 'AC' }, 2.1, 1.9, 1.6, 100],
    ['قواطع وحماية', 'Suntree', 'DC MCB', { a: 63, type: 'DC' }, 12, 10, 7, 10],
    ['قواطع وحماية', 'Suntree', 'SPD 1000V', { a: 40, type: 'DC' }, 15, 13, 9, 6],
    ['حوامل وتثبيت', 'محلي', 'حامل ألمنيوم لوحين', {}, 35, 32, 24, 8],
    ['طلمبات', 'Pedrollo', '4SR غاطسة', { hp: 3 }, 650, 620, 520, 1],
    ['إكسسوارات', 'Staubli', 'MC4 وصلة', {}, 2, 1.5, 0.8, 50]
  ];
  const items_ = [];
  for (const [cn, b, m, sp, r, w, c, mn] of IT) {
    const cat = D('item_categories').find(x => x.name === cn);
    const it = await A('items', { category_id: cat.id, code: nextCode(cat), brand: b, model: m, specs: sp, unit: cat.unit, units: cat.units || [], retail_usd: r, wholesale_usd: w, min_qty: mn, active: true, note: '' });
    it._cost = c; items_.push(it);
  }
  const byM = (b, m, x) => items_.find(i => i.brand === b && i.model === m && (!x || Object.values(i.specs).includes(x)));

  /* --- أرصدة افتتاحية --- */
  const opening = [
    [WH, [[0, 80], [1, 60], [2, 30], [3, 12], [4, 10], [5, 8], [6, 3], [7, 6], [8, 8], [9, 4], [10, 16], [11, 20], [12, 6], [13, 20], [14, 1500], [15, 1000], [16, 400], [17, 40], [18, 20], [19, 30], [20, 2], [21, 300]]],
    [L1, [[0, 30], [1, 20], [2, 15], [4, 4], [5, 4], [7, 3], [8, 3], [10, 8], [11, 8], [12, 2], [13, 8], [14, 400], [15, 300], [16, 100], [17, 20], [18, 10], [19, 10], [21, 100]]],
    [L2, [[0, 15], [1, 15], [2, 10], [4, 3], [5, 3], [7, 2], [8, 2], [10, 6], [11, 6], [13, 6], [14, 300], [15, 200], [17, 12], [19, 6], [21, 80]]],
    [L3, [[0, 12], [2, 10], [3, 4], [4, 2], [5, 3], [7, 2], [9, 2], [10, 4], [11, 6], [13, 5], [14, 300], [15, 200], [17, 10], [19, 6], [21, 80]]]
  ];
  for (const [l, xs] of opening) for (const [i, q] of xs) await sm({ item_id: items_[i].id, location_id: l.id, date: d0, qty: q, cost_usd: items_[i]._cost, type: 'opening', ref_id: null, note: 'رصيد افتتاحي' });
  for (const l of [L1, L2, L3]) await mv({ account_id: acc(l, 'cash').id, location_id: l.id, date: d0, amount: 3000000, type: 'opening', ref_id: null, note: 'رصيد افتتاحي' });
  await mv({ account_id: 'acc-bankak', location_id: HQ, date: d0, amount: 6000000, type: 'opening', ref_id: null, note: 'رصيد افتتاحي — حساب المدير' });
  await mv({ account_id: 'acc-intl', location_id: HQ, date: d0, amount: 1500, type: 'opening', ref_id: null, note: 'رصيد افتتاحي — حساب المدير' });
  await mv({ account_id: acc(WH, 'cash').id, location_id: WH.id, date: d0, amount: 500000, type: 'opening', ref_id: null, note: 'رصيد افتتاحي' });

  /* --- الموردون والزبائن --- */
  const sJinko = await A('suppliers', { name: 'وكيل جينكو ولونجي - الخرطوم', phone: '0912004455', kind: 'local', currency: 'USD', note: '', active: true });
  const sDubai = await A('suppliers', { name: 'شركة الخليج للطاقة - دبي', phone: '00971501234567', kind: 'import', currency: 'USD', note: 'شحن بحري إلى بورتسودان', active: true });
  const sCable = await A('suppliers', { name: 'محلات الأمين للكوابل', phone: '0911223344', kind: 'local', currency: 'SDG', note: '', active: true });
  const CU = [['عثمان الطيب', 'retail'], ['هاشم إبراهيم', 'retail'], ['آمنة محمد علي', 'retail'], ['مدرسة الفلاح الخاصة', 'retail'], ['صيدلية النور', 'retail'], ['الحاج عبدالرحيم', 'retail'],
    ['م. عادل للتركيبات', 'wholesale'], ['فني ياسين الشمسي', 'wholesale'], ['محلات الريان للكهرباء', 'wholesale'], ['مزرعة أبو حمد', 'retail'], ['مخبز الهدى', 'retail'], ['سامي عثمان', 'retail']];
  const custs = [];
  for (const [n, t] of CU) custs.push(await A('customers', { name: n, phone: '09' + ri(10000000, 99999999), type: t, address: '', note: '', active: true }));
  const ENG = [];
  for (const [n, r] of [['م. عادل', 20], ['م. ياسين', 25], ['م. حسن', 20]]) ENG.push(await A('engineers', { name: n, rate: r, phone: '09' + ri(10000000, 99999999), active: true }));

  /* --- مساعدات البيع والإقفال --- */
  const priceAt = (usd, r) => { const raw = usd * r, set = 1000; const step = raw < 10000 ? 100 : raw < 100000 ? 500 : set; return Math.ceil(raw / step) * step; };
  async function sell(l, d, cust, spec, opt = {}) {
    const r = rateOn(d), ptype = cust?.type || 'retail';
    const lines = [];
    for (const [it, q0] of spec) {
      const av = stock(it.id, l.id); if (av <= 0) continue;
      const big = (it.units || [])[0], useBig = big && q0 >= big.f && rnd() < 0.5;
      let uqty = useBig ? Math.floor(Math.min(q0, av) / big.f) : Math.min(q0, Math.floor(av));
      if (uqty <= 0) continue;
      const unit = useBig ? big.n : it.unit, f = useBig ? big.f : 1;
      const price = priceAt(ptype === 'wholesale' ? it.wholesale_usd : it.retail_usd, r) * f;
      lines.push({ item_id: it.id, uqty, unit, qty: uqty * f, price, total: uqty * price, cost_usd: avgCost(it.id) });
    }
    if (!lines.length) return null;
    const sub = lines.reduce((t, x) => t + x.total, 0);
    const disc = opt.disc ? Math.round(sub * opt.disc / 1000) * 10 : 0;
    const inst = opt.inst || 0, total = sub - disc + inst;
    let pays;
    const p = (m, a) => ({ method: 'acc', account_id: acc(l, m).id, amount: a, currency: acc(l, m).currency, amount_sdg: m === 'intl' ? a * r : a });
    if (opt.bank) { const cash = Math.round(total * 0.2 / 1000) * 1000; pays = [p('cash', cash), { method: 'bank', bank: opt.bank, account_id: acc(l, 'bankak').id, amount: total - cash, currency: 'SDG', amount_sdg: total - cash }]; }
    else {
      const sch = rnd();
      if (sch < 0.45) pays = [p('cash', total)];
      else if (sch < 0.7) pays = [p('bankak', total)];
      else if (sch < 0.8) pays = [p('fawry', total)];
      else if (sch < 0.92) { const c = Math.round(total * 0.4 / 1000) * 1000; pays = [p('cash', c), p('bankak', total - c)]; }
      else { const usd = Math.floor(total / r / 2); pays = [p('intl', usd), p('cash', total - usd * r)]; }
    }
    const inv = await A('invoices', { location_id: l.id, date: d, customer_id: cust?.id || null, ptype, lines, subtotal: sub, discount: disc, install: inst, ...(() => { const e = inst ? pick(ENG) : null; return { engineer: e?.name || '', engineer_id: e?.id || null, eng_rate: e?.rate ?? null, eng_comm: e ? Math.round(inst * e.rate / 100) : 0 }; })(), total, rate: r, total_usd: round(total / r, 'USD'), note: '', no: docNo('invoices', 'F', l.id), payments: pays, quote_id: opt.quote || null, status: 'active' });
    for (const x of lines) await sm({ item_id: x.item_id, location_id: l.id, date: d, qty: -x.qty, type: 'sale', ref_id: inv.id, note: inv.no });
    for (const y of pays) {
      await mv({ account_id: y.account_id, location_id: l.id, date: d, amount: y.amount, type: 'sale', ref_id: inv.id, note: inv.no + ' — ' + (y.method === 'bank' ? 'تمويل ' + y.bank + ' — ' : '') + custName(inv.customer_id) });
    }
    return inv;
  }
  const P = (b, m, x) => byM(b, m, x);
  const systems = [
    () => [[P('Jinko', 'Tiger Neo'), ri(4, 8)], [P('Growatt', 'SPF 5000 ES'), 1], [P('Felicity', 'LPBF48100'), ri(1, 2)], [P('Elsewedy', 'PV1-F', 6), ri(40, 100)], [P('Staubli', 'MC4 وصلة'), ri(4, 10)]],
    () => [[P('Longi', 'Hi-MO 6'), ri(4, 6)], [P('Growatt', 'SPF 3500 ES'), 1], [P('Narada', 'MPG12V200'), 2], [P('Elsewedy', 'PV1-F', 4), ri(30, 60)], [P('Suntree', 'DC MCB'), 2]],
    () => [[P('JA Solar', 'JAM72'), ri(2, 4)], [P('Must', 'PV1800'), 1], [P('Ritar', 'DG12-100'), 2], [P('Generic', 'PWM-30'), 1]],
    () => [[P('Jinko', 'Tiger Neo'), ri(10, 16)], [P('Deye', 'SUN-8K'), 1], [P('Felicity', 'LPBF48100'), ri(2, 3)], [P('Suntree', 'SPD 1000V'), 1], [P('محلي', 'حامل ألمنيوم لوحين'), ri(4, 8)]],
    () => [[pick(items_.slice(0, 3)), ri(1, 4)]],
    () => [[P('Elsewedy', 'PV1-F', 6), ri(20, 200)], [P('Staubli', 'MC4 وصلة'), ri(10, 40)]],
    () => [[pick([P('Narada', 'MPG12V200'), P('Ritar', 'DG12-100')]), ri(1, 4)]]
  ];
  async function closeDay(l, d, diff, note_) {
    if (locked(l.id, d) || !D('cash_moves').some(m => m.location_id === l.id && m.date === d)) return;
    at(d, 21);
    const lines = closingLines(l.id, d).map(x => { const a = byId('cash_accounts', x.account_id); const df = diff && a.method === 'cash' ? diff : 0; return { ...x, actual: x.expected + df, diff: df }; });
    for (const x of lines) if (x.diff) await mv({ account_id: x.account_id, location_id: l.id, date: d, amount: x.diff, type: 'closing_diff', ref_id: null, note: 'فرق تقفيل ' + d + ' — ' + note_ });
    await A('day_closings', { location_id: l.id, date: d, lines, note: note_ || '', status: 'approved', prepared_by: emp[l.id]?.id || mgr.id, approved_by: mgr.id, approved_at: ts });
  }
  async function expense(l, d, cat, amt, note_, m = 'cash') {
    const a = acc(l, m), r = rateOn(d);
    const e = await A('expenses', { location_id: l.id, date: d, category_id: ecat(cat).id, amount: amt, account_id: a.id, currency: 'SDG', rate: r, amount_sdg: amt, amount_usd: round(amt / r, 'USD'), note: note_, photo: null, status: 'active' });
    await mv({ account_id: a.id, location_id: l.id, date: d, amount: -amt, type: 'expense', ref_id: e.id, note: cat + (note_ ? ' — ' + note_ : '') });
  }
  async function transfer(from, to, d, lines, recvDay) {
    S.user = mgr; at(d, 9);
    const t = await A('stock_transfers', { no: nextNo('stock_transfers', 'TR'), from_id: from.id, to_id: to.id, date: d, lines: lines.map(([it, q]) => ({ item_id: it.id, qty: q })), status: 'sent', sent_by: mgr.id, note: 'مع السائق' });
    for (const [it, q] of lines) await sm({ item_id: it.id, location_id: from.id, date: d, qty: -q, type: 'transfer_out', ref_id: t.id, note: t.no + ' إلى ' + to.name });
    if (recvDay == null) return t;
    at(recvDay, 11); S.user = emp[to.id] || mgr;
    for (const [it, q] of lines) await sm({ item_id: it.id, location_id: to.id, date: recvDay, qty: q, type: 'transfer_in', ref_id: t.id, note: t.no + ' من ' + from.name });
    Object.assign(t, { status: 'received', recv: lines.map(x => x[1]), recv_note: '', received_by: S.user.id, received_at: ts, shortage: false }); await put('stock_transfers', t);
    return t;
  }
  async function po(sup, to, d, lines, cur) {
    S.user = mgr; at(d, 10);
    return A('purchase_orders', { no: nextNo('purchase_orders', 'PO'), supplier_id: sup.id, location_id: to.id, currency: cur, date: d, lines: lines.map(([it, q, p]) => ({ item_id: it.id, qty: q, uqty: q, unit: it.unit, uprice: p })), status: 'ordered', paid: 0, payments: [], note: '' });
  }
  async function poRecv(o, d, extra, xacc) {
    S.user = mgr; at(d, 12); const r = rateOn(d);
    const value = o.lines.reduce((t, l) => t + l.qty * (o.currency === 'USD' ? l.uprice : l.uprice / r), 0), xu = extra / r;
    for (const l of o.lines) { const u = o.currency === 'USD' ? l.uprice : l.uprice / r; await sm({ item_id: l.item_id, location_id: o.location_id, date: d, qty: l.qty, cost_usd: u + (value ? xu * u / value : 0), type: 'receipt', ref_id: o.id, note: o.no + ' — ' + sup_(o) }); }
    if (extra) await mv({ account_id: xacc.id, location_id: xacc.location_id, date: d, amount: -extra, type: 'landed_cost', ref_id: o.id, note: 'مصاريف ' + o.no + ' (ترحيل/جمارك)' });
    Object.assign(o, { status: 'received', recv: o.lines.map(l => ({ uqty: l.uqty, uprice: l.uprice })), total: o.lines.reduce((t, l) => t + l.uqty * l.uprice, 0), extra, recv_note: '', received_by: mgr.id, received_at: ts, rate: r });
    await put('purchase_orders', o);
  }
  const sup_ = o => byId('suppliers', o.supplier_id).name;
  async function poPayD(o, d, a, amount) {
    at(d, 13); const r = rateOn(d);
    const applied = a.currency === o.currency ? amount : (a.currency === 'SDG' ? amount / r : amount * r);
    await mv({ account_id: a.id, location_id: a.location_id, date: d, amount: -amount, type: 'supplier_pay', ref_id: o.id, note: 'سداد ' + o.no + ' — ' + sup_(o) });
    o.payments = (o.payments || []).concat([{ account_id: a.id, amount, currency: a.currency, rate: r, applied: round(applied, o.currency), date: d, by: mgr.id }]);
    o.paid = round(o.payments.reduce((t, p) => t + p.applied, 0), o.currency); await put('purchase_orders', o);
  }

  for (const l of L) await closeDay(l, d0);

  /* --- الأيام --- */
  let po1, po2;
  for (let k = -29; k <= 0; k++) {
    const d = day(k);
    // أحداث الشراء والتحويل
    if (k === -20) po1 = await po(sJinko, WH, d, [[P('Jinko', 'Tiger Neo'), 60, 70], [P('Longi', 'Hi-MO 6'), 40, 66]], 'USD');
    if (k === -18) await poRecv(po1, d, 450000, acc(L1, 'cash'));
    if (k === -17) await poPayD(po1, d, acc(L1, 'bankak'), Math.round(po1.total / 2 * rateOn(d) / 1000) * 1000);
    if (k === -22) { await transfer(WH, L1, d, [[P('Jinko', 'Tiger Neo'), 30], [P('Longi', 'Hi-MO 6'), 20], [P('JA Solar', 'JAM72'), 10]], d); await transfer(WH, L3, d, [[P('Longi', 'Hi-MO 6'), 10], [P('JA Solar', 'JAM72'), 8]], d); }
    if (k === -15) await transfer(WH, L2, d, [[P('Jinko', 'Tiger Neo'), 20], [P('Longi', 'Hi-MO 6'), 10]], d);
    if (k === -13) await transfer(WH, L1, d, [[P('Jinko', 'Tiger Neo'), 25], [P('Longi', 'Hi-MO 6'), 15]], d);
    if (k === -10) { await poPayD(po1, d, acc(L1, 'cash'), Math.ceil((po1.total - po1.paid) * rateOn(d) / 1000) * 1000); po2 = await po(sDubai, WH, d, [[P('Felicity', 'LPBF48100'), 20, 650], [P('Deye', 'SUN-8K'), 6, 1150], [P('Growatt', 'SPF 5000 ES'), 8, 430]], 'USD'); }
    if (k === -7) { await poRecv(po2, d, 1800000, acc(L1, 'cash')); await poPayD(po2, d, acc(L1, 'intl'), 300); }
    if (k === -6) { await transfer(WH, L1, d, [[P('Felicity', 'LPBF48100'), 6], [P('Growatt', 'SPF 5000 ES'), 3], [P('Deye', 'SUN-8K'), 2]], d); await transfer(WH, L3, d, [[P('Felicity', 'LPBF48100'), 4], [P('Jinko', 'Tiger Neo'), 16]], day(k + 1)); }
    if (k === -2) await po(sCable, WH, d, [[P('Elsewedy', 'PV1-F', 6), 1000, 2300], [P('Elsewedy', 'PV1-F', 4), 500, 1600]], 'SDG');
    if (k === -1) await transfer(WH, L2, d, [[P('Felicity', 'LPBF48100'), 3], [P('Growatt', 'SPF 5000 ES'), 2], [P('Elsewedy', 'PV1-F', 6), 200]], null);
    // تموين دوري للفروع من المخزن كل 4 أيام لما نقص عن حد الطلب
    if (k % 4 === 0 && k < 0) for (const l of [L1, L2, L3]) {
      const ls = items_.map(it => { const need = Math.ceil((it.min_qty || 1) * 3) - stock(it.id, l.id); return [it, Math.min(need, Math.floor(stock(it.id, WH.id) * 0.4))]; }).filter(x => x[1] > 0 && stock(x[0].id, l.id) < (x[0].min_qty || 1) * 1.5);
      if (ls.length) await transfer(WH, l, d, ls, d);
    }
    if (k % 8 === 0 && k < 0) {
      // إعادة تعبئة المخزن من المورد المحلي عند النقص
      const ls = items_.filter(it => stock(it.id, WH.id) < (it.min_qty || 1) * 2).map(it => [it, Math.ceil((it.min_qty || 1) * 3), it._cost]);
      if (ls.length) {
        const o = await po(sJinko, WH, d, ls, 'USD'); await poRecv(o, d, 0, null);
        // السداد من بنكك الفروع حسب المتاح، والباقي يبقى ديناً على المحل للمورد
        for (const l of [L1, L2, L3]) for (const m of ['bankak', 'cash']) {
          const need = Math.ceil((o.total - o.paid) * rateOn(d) / 1000) * 1000, a = acc(l, m);
          const amt = Math.min(need, Math.floor(bal(a.id) * 0.85 / 1000) * 1000);
          if (amt > 0 && need > 0) await poPayD(o, d, a, amt);
        }
      }
    }
    // الجرد
    if (k === -12 && items_.slice(0, 4).some(i => stock(i.id, L1.id) > 0)) {
      at(d, 18); S.user = mgr;
      const it = items_.slice(0, 4).sort((x, y) => stock(y.id, L1.id) - stock(x.id, L1.id))[0], sys = stock(it.id, L1.id);
      const c = await A('stocktakes', { no: nextNo('stocktakes', 'CNT'), location_id: L1.id, date: d, category_id: it.category_id, status: 'approved', prepared_by: emp[L1.id].id, approved_by: mgr.id, approved_at: ts, note: 'لوح مكسور في المعرض',
        lines: items_.filter(i => i.category_id === it.category_id).map(i => { const s_ = stock(i.id, L1.id); return { item_id: i.id, system: s_, counted: i === it ? s_ - 1 : s_, diff: i === it ? -1 : 0 }; }), value_usd: -avgCost(it.id) });
      await sm({ item_id: it.id, location_id: L1.id, date: d, qty: -1, type: 'count_adjust', ref_id: c.id, note: c.no + ' — لوح مكسور في المعرض' });
    }
    // مبيعات الفروع ومنصرفاتها
    for (const l of [L1, L2, L3]) {
      S.user = emp[l.id];
      const n = k === 0 ? 3 : l === L1 ? ri(1, 4) : ri(0, 3);
      for (let j = 0, made = 0, tries = 0; made < n && tries < 12; tries++) {
        at(d, ri(9, 19));
        const cust = rnd() < 0.65 ? pick(custs) : null;
        const spec = pick(systems)();
        const big = spec.length >= 4;
        if (await sell(l, d, cust, spec, { inst: big && rnd() < 0.6 ? ri(8, 25) * 10000 : 0, disc: cust?.type === 'wholesale' ? 0 : (rnd() < 0.2 ? 2 : 0) })) made++;
      }
      if ((k === -14 && l === L1) || (k === -6 && l === L2)) { at(d, 16); await sell(l, d, pick(custs.filter(c => c.type === 'retail')), systems[3](), { inst: 250000, bank: k === -14 ? 'بنك الخرطوم' : 'بنك فيصل الإسلامي' }); }
      at(d, 13);
      if (rnd() < 0.7) await expense(l, d, 'وقود مولد', ri(15, 45) * 1000, 'جازولين للمولد');
      if (rnd() < 0.3) await expense(l, d, 'ترحيل ونقل', ri(20, 80) * 1000, 'ترحيل بضاعة لزبون');
      if (rnd() < 0.4) await expense(l, d, 'ضيافة', ri(5, 15) * 1000, 'شاي وماء');
      if (k === -5) { const u0 = S.user; S.user = mgr; await expense(l, d, 'إيجار', 900000, 'إيجار الشهر', 'bankak'); await expense(l, d, 'رواتب', 1200000, 'رواتب العمال', 'bankak'); S.user = u0; }
      if (k === -9) await expense(l, d, 'كهرباء واتصالات', ri(40, 90) * 1000, 'رصيد وإنترنت');
    }
    // عروض الأسعار
    if ([-12, -4, -1, 0].includes(k)) {
      S.user = emp[L1.id]; at(d, 15);
      const cust = pick(custs), r = rateOn(d), spec = systems[k === 0 ? 3 : 0]();
      const lines = spec.map(([it, q]) => { const price = priceAt(it.retail_usd, r); return { item_id: it.id, uqty: q, unit: it.unit, qty: q, price, total: q * price, cost_usd: null }; });
      const sub = lines.reduce((t, x) => t + x.total, 0);
      await A('quotes', { location_id: L1.id, date: d, customer_id: cust.id, ptype: 'retail', lines, subtotal: sub, discount: 0, install: 200000, engineer: ENG[0].name, engineer_id: ENG[0].id, total: sub + 200000, rate: r, total_usd: round((sub + 200000) / r, 'USD'), note: '', no: docNo('quotes', 'Q', L1.id), validity: 7, status: 'open' });
    }
    // صرف نسب المهندسين أسبوعياً (تبقى نسب الأيام الأخيرة مستحقة)
    if ([-22, -15, -8].includes(k)) {
      S.user = mgr; at(d, 18); const cat = D('expense_categories').find(c => c.name === 'أجرة مهندس');
      for (const e of ENG) {
        const due = D('invoices').filter(x => x.engineer_id === e.id && x.status !== 'cancelled').reduce((t, x) => t + (x.eng_comm || 0), 0) - D('expenses').filter(x => x.engineer_id === e.id).reduce((t, x) => t + x.amount_sdg, 0);
        if (due <= 0) continue;
        const ac = acc(L1, 'cash'), r = rateOn(d);
        const x = await A('expenses', { location_id: L1.id, date: d, category_id: cat.id, amount: due, account_id: ac.id, currency: 'SDG', rate: r, amount_sdg: due, amount_usd: round(due / r, 'USD'), note: e.name + ' — نسبة تركيبات الأسبوع', photo: null, status: 'active', engineer_id: e.id });
        await mv({ account_id: ac.id, location_id: L1.id, date: d, amount: -due, type: 'expense', ref_id: x.id, note: 'أجرة مهندس — ' + e.name });
      }
    }
    if (k === -3) { S.user = mgr; at(d, 20); await mv({ account_id: acc(L1, 'cash').id, location_id: L1.id, date: d, amount: -1000000, type: 'owner_draw', ref_id: null, note: 'مسحوبات شخصية' }); }
    // الإقفال اليومي لكل الأيام السابقة (اليوم يبقى مفتوحاً)
    if (k < 0) for (const l of L) {
      S.user = mgr;
      if (k === -11 && l === L2) await closeDay(l, d, -5000, 'خطأ في إرجاع الباقي لزبون');
      else if (k === -4 && l === L3) await closeDay(l, d, 2000, 'زيادة غير معروفة المصدر');
      else await closeDay(l, d);
    }
  }
  S.user = mgr; S.loc = L1.id; S.view = 'home'; S.sub = {}; S.f = {};
}

