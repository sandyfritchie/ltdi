// ------------------------------------------- tooltips, and bars that stay in view
const tipEl = () => document.getElementById('tip');
export function tipShow(e, html) { const t = tipEl(); if (!t) return; t.innerHTML = html; t.hidden = false;
  // beside the pointer, kept inside the window: above it near the bottom edge, left of it near the right
  const w = t.offsetWidth, h = t.offsetHeight, W = window.innerWidth, H = window.innerHeight;
  const x = Math.max(8, Math.min(e.clientX + 14, W - w - 8)), y = e.clientY + 14 + h > H - 8 ? Math.max(8, e.clientY - h - 10) : e.clientY + 14;
  t.style.left = x + 'px'; t.style.top = y + 'px'; }
export function tipHide() { const t = tipEl(); if (t) t.hidden = true; }
// One set of listeners on the container for all its tips (the map has thousands of dots and areas), once
// per container: the tip of whatever [data-tip] element the pointer or focus is on
export function bindTips(root) {
  if (root._tips) return;
  root._tips = true;
  let over = null;
  root.addEventListener('mousemove', e => { const el = e.target.closest && e.target.closest('[data-tip]');
    if (el && root.contains(el)) { over = el; tipShow(e, el.getAttribute('data-tip')); } else if (over) { over = null; tipHide(); } });
  root.addEventListener('mouseleave', () => { over = null; tipHide(); });
  root.addEventListener('focusin', e => { const el = e.target.closest && e.target.closest('[data-tip]');
    if (el && root.contains(el)) { const r = el.getBoundingClientRect(); tipShow({ clientX: r.left, clientY: r.bottom }, el.getAttribute('data-tip')); } });
  root.addEventListener('focusout', tipHide);
}


// Keep the filters at the top of the window once they scroll up there. Done in script rather than
// with position: sticky, which stops working when the page is hosted inside a frame or a container
// that clips overflow; a scroll listener on the document hears whichever element is scrolling.
// what stays at the top of the window: the header, bar and totals, or on a phone the header alone, held up so
// only its search box shows (--stickoff); its height kept in --toph for the styles
const stuckTop = () => { const t = document.querySelector('.top'); return t && getComputedStyle(t).display === 'contents' ? t.querySelector('header') : t; };
const topH = () => { const e = stuckTop(); return e ? e.offsetHeight + (parseFloat(getComputedStyle(e).top) || 0) : 0; };
function setTop() {
  const t = document.querySelector('.top'), h = t.querySelector('header'), root = document.documentElement.style;
  root.setProperty('--stickoff', -(document.getElementById('go').getBoundingClientRect().top - h.getBoundingClientRect().top - 12) + 'px');
  root.setProperty('--toph', topH() + 'px');
}
if (window.ResizeObserver && document.querySelector('.top')) { const ro = new ResizeObserver(setTop); ro.observe(document.querySelector('.top')); ro.observe(document.querySelector('.top header')); }
export function pinBar(bar) {
  if (!bar) return;
  const spot = document.createElement('div'); bar.before(spot);
  const update = () => {
    if (!bar.isConnected) { document.removeEventListener('scroll', update, true); removeEventListener('resize', update); return; }
    // pinned 12px under what stays at the top, once it would scroll above that; not while the panel is shut,
    // when its place has no position
    const r = spot.getBoundingClientRect(), pin = !!spot.offsetParent && r.top < topH() + 12;
    if (pin !== bar.classList.contains('stuck')) {
      bar.classList.toggle('stuck', pin);
      spot.style.height = pin ? bar.offsetHeight + 'px' : '';
    }
    if (pin) { bar.style.left = r.left + 'px'; bar.style.width = r.width + 'px'; } else { bar.style.left = bar.style.width = ''; }
  };
  document.addEventListener('scroll', update, true);
  addEventListener('resize', update);
  // opening or shutting the panel (a class on the box round it) places it afresh
  const box = bar.closest('.withside'); if (box) new MutationObserver(update).observe(box, { attributes: true, attributeFilter: ['class'] });
  update();
}
