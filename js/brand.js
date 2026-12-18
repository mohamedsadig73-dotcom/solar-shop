'use strict';
/* ===================== هوية المحل (مطابقة لملف Figma) =====================
   الرمز: زهرة شمسية بثماني بتلات (أشعة) وقلبها لوح طاقة شمسية.
   الألوان: كحلي #0E2A47 · ذهبي #F4A51C · ذهبي فاتح #FFC94D */
const BRAND = { navy: '#0E2A47', navy2: '#1C3F66', gold: '#F4A51C', gold2: '#FFC94D', tint: '#FFF6E0' };
function markSVG(variant = 'color', size) {
  const c = { color: [BRAND.gold, BRAND.gold2, BRAND.navy, '#fff'], mono: [BRAND.navy, BRAND.navy2, BRAND.navy, '#fff'], reversed: [BRAND.gold, BRAND.gold2, '#fff', BRAND.navy] }[variant];
  const p = Array.from({ length: 8 }, (_, k) => `<path d="M60 3C68 17 69 31 60 43C51 31 52 17 60 3Z" fill="${k % 2 ? c[1] : c[0]}" transform="rotate(${k * 45} 60 60)"/>`).join('');
  return `<svg viewBox="0 0 120 120" ${size ? `width="${size}" height="${size}"` : ''} xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${p}<circle cx="60" cy="60" r="18" fill="${c[2]}"/><rect x="51" y="51" width="18" height="18" rx="2.5" fill="none" stroke="${c[3]}" stroke-width="2.2"/><path d="M60 51V69M51 60H69" stroke="${c[3]}" stroke-width="2.2"/></svg>`;
}
// يقسم اسم المحل إلى اسم رئيسي وسطر وصفي: «زهرة المدائن» + «للطاقة الشمسية»
function brandParts() {
  const st = settings(), full = (byId('meta', 'shop')?.name || '').trim();
  const m = full.match(/^(.*?)\s+(لل\S+.*)$/);
  return { name: m ? m[1] : full, tag: m ? m[2] : '', en: (st.name_en || '').trim(), logo: st.logo || '' };
}
function brandMarkHTML(variant) { const b = brandParts(); return b.logo ? `<img src="${b.logo}" alt="">` : markSVG(variant); }
function lockupHTML(variant = 'color') {
  const b = brandParts();
  return `<div class="lockup ${variant}"><div class="lk-mark">${brandMarkHTML(variant)}</div><div class="lk-words"><div class="lk-name">${esc(b.name)}</div>${b.tag ? `<div class="lk-tag">${esc(b.tag)}</div>` : ''}${b.en ? `<div class="lk-en">${esc(b.en)}</div>` : ''}</div></div>`;
}
// للتوافق مع الكود السابق
function brandMark() { return brandMarkHTML('color'); }
