'use strict';
/* ===================== المنصرفات ===================== */
function vExpenses() {
  const f = S.f.exp || (S.f.exp = { from: monthStart(), to: today(), cat: '' });
  const L = S.loc;
  const xs = D('expenses').filter(e => e.location_id === L && e.date >= f.from && e.date <= f.to && (!f.cat || e.category_id === f.cat))
    .sort((a, b) => a.date !== b.date ? (a.date < b.date ? 1 : -1) : (a.created_at < b.created_at ? 1 : -1));
  const act = xs.filter(e => e.status !== 'cancelled'), tot = act.reduce((s, e) => s + e.amount_sdg, 0);
  const byC = {}; for (const e of act) byC[e.category_id] = (byC[e.category_id] || 0) + e.amount_sdg;
  const top = Object.entries(byC).sort((a, b) => b[1] - a[1])[0];
  const days = [...new Set(xs.map(e => e.date))];
  return `<div class="toolbar"><button class="btn pri" onclick="App.expenseForm()">${icon('minus')} مصروف جديد</button></div>`
    + rangeBar('exp') + chipRow([['', 'كل التصنيفات']].concat(cats().map(c => [c.id, c.name])), f.cat, k => `App.setF('exp','cat','${k}')`)
    + `<div style="height:6px"></div>` + tiles([['الإجمالي', fmt(tot, 'SDG'), act.length + ' عملية'], ['الأكبر', top ? esc(byId('expense_categories', top[0])?.name) : '—', top ? fmt(top[1], 'SDG') : '']])
    + (xs.length ? days.map(d => { const ds = xs.filter(e => e.date === d);
      return sect(dayLabel(d), fmt(ds.filter(e => e.status !== 'cancelled').reduce((s, e) => s + e.amount_sdg, 0), 'SDG')) + list(ds.map(e => { const a = byId('cash_accounts', e.account_id), c = e.status === 'cancelled';
        return cell({ icon: 'minus', tint: c ? 'var(--label3)' : 'var(--orange)', title: esc(byId('expense_categories', e.category_id)?.name),
          sub: [esc(e.note), tm(e.created_at), e.photo ? 'بإيصال' : ''].filter(Boolean).join(' · '), end: fmt(e.amount, a?.currency), endSub: c ? 'ملغي' : esc(a?.name), dim: c, onclick: `App.expenseView('${e.id}')` }); })); }).join('')
      : emptyState('لا توجد منصرفات في هذه الفترة', 'wallet'));
}
function expenseView(id) {
  const e = byId('expenses', id), a = byId('cash_accounts', e.account_id), c = e.status === 'cancelled';
  modal(byId('expense_categories', e.category_id)?.name || 'مصروف', `<div class="hero" style="text-align:center"><div class="muted">${e.date} · ${esc(locName(e.location_id))}</div><div class="big" style="text-align:center">${fmt(e.amount, a?.currency)}</div>${a?.currency === 'USD' ? '' : `<div class="muted">≈ ${e.amount_usd != null ? fmt(e.amount_usd, 'USD') : '—'}</div>`}</div>
    <div class="card"><div class="kv"><span>دُفع من</span><b>${esc(accName(a))}</b></div><div class="kv"><span>سجّله</span><b>${esc(userName(e.created_by))} · ${tm(e.created_at)}</b></div>
      ${e.note ? `<div class="kv"><span>ملاحظة</span><b>${esc(e.note)}</b></div>` : ''}${c ? `<div class="kv"><span>أُلغي</span><b class="neg">${esc(e.cancel_reason)}</b></div>` : ''}</div>
    ${e.photo ? `<img src="${e.photo}" style="width:100%;border-radius:var(--r)">` : e.photo_path ? `<img id="ph_${e.id}" alt="" style="width:100%;border-radius:var(--r);min-height:60px;background:var(--fill)">${(setTimeout(() => cloudPhoto(e.photo_path, 'ph_' + e.id), 0), '')}` : ''}
    ${!c && isMgr() ? `<button class="btn bad" style="width:100%;margin-top:12px" onclick="App.close();App.cancelExpense('${e.id}')">إلغاء المصروف</button>` : ''}`);
}
function expenseForm() {
  const L = S.loc; S.photo = null;
  modal('مصروف جديد — ' + locName(L), `
    <div class="f2"><div><label>التاريخ</label><input id="e_d" type="date" value="${today()}" max="${today()}"></div>
    <div><label>المبلغ</label><input id="e_a" inputmode="decimal" placeholder="0"></div></div>
    <label>التصنيف</label><select id="e_c">${cats().filter(catAllowed).map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select>
    <label>دُفع من</label><select id="e_acc">${outAccs(L).map(a => `<option value="${a.id}">${esc(accName(a))} — الرصيد ${fmt(bal(a.id), a.currency)}</option>`).join('')}</select>
    <label>ملاحظة</label><input id="e_n" placeholder="مثلاً: ترحيل ألواح من بورتسودان">
    <label class="btn" style="width:100%;margin-top:14px">${icon('camera')} إرفاق صورة الإيصال<input type="file" accept="image/*" capture="environment" style="display:none" onchange="App.pickPhoto(this)"></label><div id="e_ph" class="muted center"></div>`,
  async () => {
    const d = v('e_d'), amt = num(v('e_a')), acc = byId('cash_accounts', v('e_acc'));
    if (!d || d > today()) return mErr('تاريخ غير صحيح');
    if (!(amt > 0)) return mErr('اكتب مبلغاً صحيحاً');
    if (!acc) return mErr('اختر الخزنة');
    if (locked(L, d)) return mErr('هذا اليوم مُقفل ومعتمد، ولا تُضاف له حركات. اختر تاريخاً غير مُقفل.');
    if (bal(acc.id) - amt < 0 && !(await ask('رصيد الخزنة لا يكفي وسيصبح سالباً. هل تريد المتابعة؟'))) return false;
    const r = rateFor(d);
    const sdg = acc.currency === 'USD' ? (r ? amt * r.rate : 0) : amt;
    const usd = acc.currency === 'USD' ? amt : (r ? amt / r.rate : null);
    const cat = byId('expense_categories', v('e_c'));
    if (!catAllowed(cat)) return mErr('هذا البند يصرفه المدير فقط');
    const e = await add('expenses', { location_id: L, date: d, category_id: cat.id, amount: amt, account_id: acc.id, currency: acc.currency, rate: r?.rate || null, amount_sdg: round(sdg, 'SDG'), amount_usd: usd == null ? null : round(usd, 'USD'), note: v('e_n').trim(), photo: S.photo, status: 'active' });
    await addMove({ account_id: acc.id, location_id: L, date: d, amount: -amt, type: 'expense', ref_id: e.id, note: cat.name + (e.note ? ' — ' + e.note : '') });
    return true;
  });
}
async function cancelExpense(id) {
  const e = byId('expenses', id); if (!e || !isMgr()) return;
  const reason = await askText('سبب إلغاء المصروف:'); if (!reason) return;
  const d = locked(e.location_id, e.date) ? today() : e.date;
  if (locked(e.location_id, d)) return note('يوم اليوم مُقفل. لا يمكن تسجيل الإلغاء.');
  await addMove({ account_id: e.account_id, location_id: e.location_id, date: d, amount: e.amount, type: 'reversal', ref_id: e.id, note: 'إلغاء: ' + reason.trim() });
  await upd('expenses', e, { status: 'cancelled', cancel_reason: reason.trim(), cancelled_by: S.user.id }, 'cancel');
  render();
}

/* ===================== الخزن ===================== */
function vTreasury() {
  const L = S.loc, own = accs(L), sh = isMgr() ? sharedAccs() : [], xs = own.concat(sh);
  if (!S.acc || !xs.some(a => a.id === S.acc)) S.acc = xs[0]?.id;
  const tile = x => `<button class="tile ${x.id === S.acc ? 'sel' : ''}" onclick="App.setAcc('${x.id}')"><span>${esc(accName(x))}</span><b class="${bal(x.id) < 0 ? 'neg' : ''}">${fmt(bal(x.id), x.currency)}</b></button>`;
  const a = byId('cash_accounts', S.acc);
  let run = 0;
  const ms = a ? movesOf(a.id).slice().sort((x, y) => x.date !== y.date ? (x.date < y.date ? -1 : 1) : (x.created_at < y.created_at ? -1 : 1)).map(m => ({ ...m, run: (run += m.amount) })).reverse().slice(0, 150) : [];
  return `<div class="toolbar"><button class="btn sm" onclick="App.moveForm('income')">${icon('down')} مقبوضات</button><button class="btn sm" onclick="App.transferForm()">${icon('swap')} تحويل</button>
      ${isMgr() ? `<button class="btn sm" onclick="App.moveForm('owner_draw')">${icon('up')} مسحوبات</button><button class="btn sm" onclick="App.moveForm('opening')">افتتاحي</button>` : ''}</div>
    <div class="tiles">${own.map(tile).join('')}</div>
    ${sh.length ? sect(HQ_NAME, 'لكل الفروع') + `<div class="tiles">${sh.map(tile).join('')}</div>` : ''}
    ${a ? sect('حركة ' + esc(accName(a)), ms.length ? ms.length + ' حركة' : '') + (ms.length ? list(ms.map(m => cell({ icon: m.amount >= 0 ? 'down' : 'up', tint: m.amount >= 0 ? 'var(--green)' : 'var(--red)',
      title: MT[m.type] || m.type, sub: [esc(m.note), dayLabel(m.date), esc(userName(m.created_by))].filter(Boolean).join(' · '),
      end: (m.amount >= 0 ? '+' : '') + fmt(m.amount, a.currency), endSub: 'الرصيد ' + fmt(m.run, a.currency), endCls: m.amount >= 0 ? 'pos' : 'neg' }))) : emptyState('لا توجد حركات', 'wallet')) : ''}`;
}
function moveForm(type) {
  const L = S.loc;
  const titles = { income: 'مقبوضات', owner_draw: 'مسحوبات المالك', opening: 'رصيد افتتاحي' };
  if (type !== 'income' && !isMgr()) return;
  modal(titles[type] + ' — ' + locName(L), `
    <div class="f2"><div><label>التاريخ</label><input id="m_d" type="date" value="${today()}" max="${today()}"></div>
    <div><label>المبلغ</label><input id="m_a" inputmode="decimal"></div></div>
    <label>الخزنة</label><select id="m_acc">${outAccs(L).map(a => `<option value="${a.id}">${esc(accName(a))}</option>`).join('')}</select>
    <label>البيان</label><input id="m_n" value="">
    ${type === 'income' ? '<p class="muted">للمقبوضات خارج الفواتير فقط. المبيعات تُسجَّل من الفواتير تلقائياً.</p>' : ''}`,
  async () => {
    const d = v('m_d'), amt = num(v('m_a')), acc = byId('cash_accounts', v('m_acc'));
    if (!d || d > today()) return mErr('تاريخ غير صحيح');
    if (!(amt > 0)) return mErr('اكتب مبلغاً صحيحاً');
    if (locked(L, d)) return mErr('هذا اليوم مُقفل ومعتمد، ولا تُضاف له حركات.');
    const sign = type === 'owner_draw' ? -1 : 1;
    await addMove({ account_id: acc.id, location_id: L, date: d, amount: sign * amt, type, ref_id: null, note: v('m_n').trim() });
    return true;
  });
}
function transferForm() {
  const L = S.loc;
  const from = outAccs(L);
  const to = D('cash_accounts').filter(a => a.active !== false && canSeeAcc(a));
  modal('تحويل بين الخزن', `
    <label>التاريخ</label><input id="t_d" type="date" value="${today()}" max="${today()}">
    <label>من خزنة</label><select id="t_f" onchange="App.tCalc()">${from.map(a => `<option value="${a.id}">${esc(locName(a.location_id))} — ${esc(accName(a))}</option>`).join('')}</select>
    <label>إلى خزنة</label><select id="t_t" onchange="App.tCalc()">${to.map(a => `<option value="${a.id}">${esc(locName(a.location_id))} — ${esc(accName(a))}</option>`).join('')}</select>
    <div class="f2"><div><label>المبلغ المحوَّل</label><input id="t_a" inputmode="decimal" oninput="App.tCalc()"></div>
    <div id="t_rw"><label>سعر الصرف</label><input id="t_r" inputmode="decimal" value="${rateFor(today())?.rate || ''}" oninput="App.tCalc()"></div></div>
    <div id="t_res" class="muted"></div>
    <label>البيان</label><input id="t_n" placeholder="مثلاً: إيداع كاش في بنكك">`,
  async () => {
    const d = v('t_d'), f = byId('cash_accounts', v('t_f')), t = byId('cash_accounts', v('t_t')), amt = num(v('t_a'));
    if (!f || !t || f.id === t.id) return mErr('اختر خزنتين مختلفتين');
    if (!(amt > 0)) return mErr('اكتب مبلغاً صحيحاً');
    if (locked(f.location_id, d) || locked(t.location_id, d)) return mErr('أحد اليومين مُقفل ومعتمد.');
    let toAmt = amt;
    if (f.currency !== t.currency) {
      const r = num(v('t_r')); if (!(r > 0)) return mErr('اكتب سعر الصرف');
      toAmt = f.currency === 'USD' ? amt * r : amt / r;
    }
    const ref = uuid(), n = v('t_n').trim();
    await addMove({ account_id: f.id, location_id: f.location_id, date: d, amount: -amt, type: 'transfer_out', ref_id: ref, note: 'إلى ' + locName(t.location_id) + ' / ' + t.name + (n ? ' — ' + n : '') });
    await addMove({ account_id: t.id, location_id: t.location_id, date: d, amount: round(toAmt, t.currency), type: 'transfer_in', ref_id: ref, note: 'من ' + locName(f.location_id) + ' / ' + f.name + (n ? ' — ' + n : '') });
    return true;
  });
  tCalc();
}
function tCalc() {
  const f = byId('cash_accounts', v('t_f')), t = byId('cash_accounts', v('t_t'));
  if (!f || !t) return;
  const diff = f.currency !== t.currency;
  $('#t_rw').style.visibility = diff ? 'visible' : 'hidden';
  const amt = num(v('t_a')), r = num(v('t_r'));
  $('#t_res').textContent = diff && amt > 0 && r > 0 ? 'يصل إلى الخزنة: ' + fmt(f.currency === 'USD' ? amt * r : amt / r, t.currency) : '';
}

/* ===================== التقفيل اليومي ===================== */
function closingLines(L, d) {
  return accs(L).map(a => {
    const ms = dayMoves(a.id, d).filter(m => m.type !== 'closing_diff');
    const opening = balBefore(a.id, d);
    const inflow = ms.filter(m => m.amount > 0).reduce((s, m) => s + m.amount, 0);
    const outflow = ms.filter(m => m.amount < 0).reduce((s, m) => s - m.amount, 0);
    return { account_id: a.id, currency: a.currency, opening, inflow, outflow, expected: opening + inflow - outflow };
  });
}
function vClosing() {
  const L = S.loc, d = S.f.cd || today();
  const c = closingOf(L, d);
  const ok = c?.status === 'approved';
  const lines = ok ? c.lines : closingLines(L, d);
  const prev = c?.lines || [];
  return `<div class="row"><span class="sp"></span>
    <input type="date" style="width:auto" value="${d}" max="${today()}" onchange="App.openClosing(this.value)"></div>
  <div class="card">${ok ? `<span class="chip ok">معتمد بواسطة ${esc(userName(c.approved_by))}</span>` : c ? `<span class="chip warn">مسودة أعدّها ${esc(userName(c.prepared_by))}</span>` : `<span class="chip mute">لم يُبدأ</span>`}
  <p class="muted">لكل خزنة: الرصيد الافتتاحي + الوارد − المنصرف = المتوقع. اكتب المبلغ الموجود فعلاً، ويظهر الفرق.</p>
  ${lines.map((l, i) => { const a = byId('cash_accounts', l.account_id); const act = ok ? l.actual : (prev.find(p => p.account_id === l.account_id)?.actual ?? ''); const df = ok ? l.diff : (act === '' ? null : act - l.expected); return `
    <div class="stat" style="margin-bottom:10px"><div class="row"><b class="sp">${esc(accName(a))}</b><span class="muted">المتوقع</span><b class="n" style="direction:ltr">${fmt(l.expected, l.currency)}</b></div>
    <div class="muted" style="margin:4px 0 8px">افتتاحي ${fmt(l.opening, l.currency)} · وارد <span class="pos">${fmt(l.inflow, l.currency)}</span> · منصرف <span class="neg">${fmt(l.outflow, l.currency)}</span></div>
    <div class="row"><span class="muted">الفعلي</span>${ok ? `<b style="direction:ltr">${fmt(l.actual, l.currency)}</b>` : `<input id="c_${i}" inputmode="decimal" value="${act}" class="sp" style="min-width:120px" oninput="App.cDiff(${i},${l.expected},'${l.currency}')">`}
    <span class="muted">الفرق</span><b id="cd_${i}" style="direction:ltr;min-width:80px">${df == null ? '' : `<span class="${round(df, l.currency) === 0 ? 'pos' : 'neg'}">${fmt(df, l.currency)}</span>`}</b></div></div>`; }).join('')}
  ${ok ? (c.note ? `<p><b>ملاحظة:</b> ${esc(c.note)}</p>` : '') : `<label>ملاحظة (سبب أي فرق)</label><textarea id="c_note">${esc(c?.note || '')}</textarea>
    <div class="row" style="margin-top:10px"><button class="btn" onclick="App.saveClosing(false)">حفظ كمسودة</button>${isMgr() ? `<button class="btn pri" onclick="App.saveClosing(true)">اعتماد وإقفال اليوم</button>` : '<span class="muted">الاعتماد للمدير.</span>'}</div>`}
  </div>`;
}
function cDiff(i, exp, cur) {
  const x = num(v('c_' + i));
  $('#cd_' + i).innerHTML = isNaN(x) ? '' : `<span class="${round(x - exp, cur) === 0 ? 'pos' : 'neg'}">${fmt(x - exp, cur)}</span>`;
}
async function saveClosing(approve) {
  const L = S.loc, d = S.f.cd || today();
  if (locked(L, d)) return;
  const lines = closingLines(L, d);
  for (let i = 0; i < lines.length; i++) {
    const x = num(v('c_' + i));
    if (isNaN(x)) { if (approve) return note('اكتب المبلغ الفعلي لكل الخزن قبل الاعتماد'); lines[i].actual = ''; }
    else { lines[i].actual = x; lines[i].diff = round(x - lines[i].expected, lines[i].currency); }
  }
  const cnote = v('c_note').trim();
  if (approve && lines.some(l => l.diff !== 0) && !cnote) return note('يوجد فرق في الخزن. اكتب سبب الفرق في الملاحظة قبل الاعتماد.');
  if (approve && !(await ask('بعد الاعتماد لا تُضاف حركات لهذا اليوم، وتُسجَّل الفروق كحركة «فرق تقفيل». متابعة؟'))) return;
  let c = closingOf(L, d);
  if (approve) note('تم اعتماد التقفيل');
  if (approve) for (const l of lines) if (l.diff) await addMove({ account_id: l.account_id, location_id: L, date: d, amount: l.diff, type: 'closing_diff', ref_id: c?.id || null, note: 'فرق تقفيل ' + d + (cnote ? ' — ' + cnote : '') });
  const data = { lines, note: cnote, status: approve ? 'approved' : 'draft', prepared_by: c?.prepared_by || S.user.id, approved_by: approve ? S.user.id : null, approved_at: approve ? new Date().toISOString() : null };
  if (c) await upd('day_closings', c, data, approve ? 'approve' : 'update');
  else c = await add('day_closings', { location_id: L, date: d, ...data });
  render();
}

