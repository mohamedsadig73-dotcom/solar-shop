'use strict';
/* ===================== مكونات الواجهة المشتركة ===================== */
Object.assign(ICONS, {
  panel: '<path d="M4 4h16l-2 12H6z"/><path d="M5 10h14M12 4v12M9 20h6M12 16v4"/>',
  battery: '<rect x="3" y="7" width="16" height="10" rx="2"/><path d="M22 11v2M7 10v4M11 10v4"/>',
  cpu: '<rect x="5" y="5" width="14" height="14" rx="2"/><path d="M9 12c1-2 2-2 3 0s2 2 3 0M9 2v3M15 2v3M9 19v3M15 19v3"/>',
  gauge: '<path d="M4 18a8 8 0 1 1 16 0"/><path d="m12 18 4-5"/>',
  cable: '<path d="M4 4v5a3 3 0 0 0 3 3h10a3 3 0 0 1 3 3v5"/><path d="M2 4h4M18 20h4"/>',
  shield: '<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6z"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  drop: '<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/>',
  plug: '<path d="M9 2v6M15 2v6M6 8h12v4a6 6 0 0 1-12 0zM12 18v4"/>',
  cart: '<circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M2 3h3l2.5 12h12L22 7H6"/>',
  swap: '<path d="M7 4 3 8l4 4M3 8h14M17 12l4 4-4 4M21 16H7"/>',
  clipboard: '<rect x="5" y="4" width="14" height="18" rx="2"/><path d="M9 4V2h6v2M9 11h6M9 15h6"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  bank: '<path d="M3 10 12 4l9 6M5 10v8M9 10v8M15 10v8M19 10v8M3 21h18"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2 20c0-3.5 3-5.5 7-5.5s7 2 7 5.5"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14.6c2.3.6 4 2.3 4 5.4"/>',
  store: '<path d="M3 9 5 4h14l2 5M3 9v11h18V9M3 9h18M9 20v-6h6v6"/>',
  tag: '<path d="M3 12V3h9l9 9-9 9z"/><circle cx="7.5" cy="7.5" r="1.5"/>',
  dollar: '<path d="M12 2v20M17 6H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>',
  phone: '<rect x="6" y="2" width="12" height="20" rx="2"/><path d="M11 18h2"/>',
  download: '<path d="M12 3v12M7 10l5 5 5-5M4 21h16"/>',
  history: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/>',
  flask: '<path d="M9 3h6M10 3v6L4 19a1.5 1.5 0 0 0 1.3 2h13.4a1.5 1.5 0 0 0 1.3-2L14 9V3"/>',
  up: '<path d="M12 19V5M5 12l7-7 7 7"/>',
  down: '<path d="M12 5v14M5 12l7 7 7-7"/>',
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>',
  calc: '<rect x="4" y="2" width="16" height="20" rx="2"/><path d="M8 6h8M8 11h.01M12 11h.01M16 11h.01M8 15h.01M12 15h.01M16 15v4M8 19h.01M12 19h.01"/>',
  camera: '<path d="M3 8a2 2 0 0 1 2-2h2l2-3h6l2 3h2a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><circle cx="12" cy="13" r="3.5"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'
});
const PAYTINT = { cash: 'var(--green)', bankak: 'var(--blue)', fawry: 'var(--orange)', intl: 'var(--indigo)', bank: 'var(--teal)' };
const CATICON = { 'ألواح شمسية': 'panel', 'إنفرترات': 'cpu', 'بطاريات': 'battery', 'منظمات شحن': 'gauge', 'كوابل': 'cable', 'قواطع وحماية': 'shield', 'حوامل وتثبيت': 'grid', 'طلمبات': 'drop', 'إكسسوارات': 'plug' };
const CATTINT = { 'ألواح شمسية': '#0A84FF', 'إنفرترات': '#5E5CE6', 'بطاريات': '#30B158', 'منظمات شحن': '#FF9500', 'كوابل': '#8E8E93', 'قواطع وحماية': '#FF3B30', 'حوامل وتثبيت': '#A2845E', 'طلمبات': '#30B0C7', 'إكسسوارات': '#AF52DE' };
const tm = s => { const d = new Date(s); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const dayLabel = d => d === today() ? 'اليوم' : d === dayOff(-1) ? 'أمس' : WD[new Date(d + 'T12:00').getDay()] + ' ' + d.slice(5).split('-').reverse().join('/');

// صف في قائمة مجمّعة: أيقونة ملونة، عنوان، وصف، قيمة على الطرف، وسهم إذا كان قابلاً للضغط
function cell(o) {
  const lead = o.icon ? `<i class="ci" style="background:${o.tint || 'var(--blue)'}">${icon(o.icon)}</i>`
    : o.letter != null ? `<i class="ci lt" style="background:${o.tint || 'var(--blue)'}">${esc(o.letter)}</i>` : '';
  return `<div class="cell${o.dim ? ' dim' : ''}${o.onclick ? ' tap' : ''}${lead ? '' : ' noic'}"${o.onclick ? ` onclick="${o.onclick}"` : ''}>${lead}
    <div class="cb"><div class="ct">${o.title}</div>${o.sub ? `<div class="cs">${o.sub}</div>` : ''}</div>
    ${o.end != null ? `<div class="ce"><b class="${o.endCls || ''}">${o.end}</b>${o.endSub ? `<span>${o.endSub}</span>` : ''}</div>` : ''}${o.onclick ? '<span class="chev"></span>' : ''}</div>`;
}
const list = rows => `<div class="list">${rows.join('')}</div>`;
const emptyState = (t, ic) => `<div class="emptyst">${icon(ic || 'box')}<div>${t}</div></div>`;
const head = (t, a) => `<div class="ph"><h2>${t}</h2>${a ? `<div class="pa">${a}</div>` : ''}</div>`;
const sect = (t, x) => `<div class="sec-t"><span>${t}</span>${x ? `<span>${x}</span>` : ''}</div>`;
const tiles = ts => `<div class="tiles">${ts.map(([k, val, s, c]) => `<div class="tile"><span>${k}</span><b class="${c || ''}">${val}</b>${s ? `<small>${s}</small>` : ''}</div>`).join('')}</div>`;
const searchBox = (val, attrs, ph) => `<div class="search">${icon('search')}<input type="search" value="${esc(val)}" placeholder="${esc(ph)}" ${attrs}></div>`;
const chipRow = (items_, cur, fn) => `<div class="chips">${items_.map(([k, n, cls]) => `<button class="fchip ${cur === k ? 'on' : ''} ${cls || ''}" onclick="${fn(k)}">${esc(n)}</button>`).join('')}</div>`;

// نطاق التاريخ بأزرار سريعة
const RANGES = [['today', 'اليوم'], ['yest', 'أمس'], ['7', '7 أيام'], ['month', 'هذا الشهر'], ['30', '30 يوماً']];
function rangeOf(p) {
  const t = today();
  return p === 'today' ? [t, t] : p === 'yest' ? [dayOff(-1), dayOff(-1)] : p === '7' ? [dayOff(-6), t] : p === 'month' ? [monthStart(), t] : [dayOff(-29), t];
}
function rangeBar(key) {
  const f = S.f[key];
  const cur = RANGES.find(([p]) => { const [a, b] = rangeOf(p); return a === f.from && b === f.to; })?.[0];
  return `<div class="chips">${RANGES.map(([p, n]) => `<button class="fchip ${cur === p ? 'on' : ''}" onclick="App.range('${key}','${p}')">${n}</button>`).join('')}
    <button class="fchip ${cur ? '' : 'on'}" onclick="App.rangeCustom('${key}')">${cur ? 'مخصص…' : esc(f.from.slice(5) + ' ← ' + f.to.slice(5))}</button></div>`;
}
function rangeCustom(key) {
  const f = S.f[key];
  modal('فترة مخصصة', `<div class="f2"><div><label>من</label><input id="rg_a" type="date" value="${f.from}" max="${today()}"></div>
    <div><label>إلى</label><input id="rg_b" type="date" value="${f.to}" max="${today()}"></div></div>`, async () => {
    const a = v('rg_a'), b = v('rg_b'); if (!a || !b || a > b) return mErr('فترة غير صحيحة');
    f.from = a; f.to = b; return true;
  }, 'تطبيق');
}
