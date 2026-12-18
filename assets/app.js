import { mockupSVG } from './mockup.js';

// Page data is a JSON block (not inline script), so the Content-Security-Policy can block inline scripts.
const DATA = window.FS_DATA || JSON.parse(document.getElementById('fs-data').textContent);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ROOT = document.body.dataset.root || '';
const EXT = document.body.dataset.ext ?? '.html';
const byHandle = Object.fromEntries(DATA.products.map(p => [p.handle, p]));
const priceFor = (p, o = {}) => { for (const [k, m] of Object.entries(p.priceBy || {})) if (o[k] != null && m[o[k]] != null) return m[o[k]]; return p.price; };
const money = n => new Intl.NumberFormat('en-CA', { style: 'currency', currency: DATA.currency }).format(n);
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

/* ---------------- cart storage ---------------- */
const KEY = 'fs-cart-v1';
let cart = [];
try { cart = JSON.parse(localStorage.getItem(KEY) || '[]').filter(l => byHandle[l.handle]); } catch { cart = []; }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(cart)); } catch {} };
const lineKey = (handle, options) => handle + '|' + Object.entries(options).map(([k, v]) => k + '=' + v).join('|');

function addToCart(handle, options, qty) {
  const key = lineKey(handle, options);
  const found = cart.find(l => l.key === key);
  if (found) found.qty = Math.min(10, found.qty + qty);
  else cart.push({ key, handle, options, qty });
  save(); renderCart();
}
function setQty(key, qty) {
  const l = cart.find(l => l.key === key);
  if (!l) return;
  if (qty <= 0) cart = cart.filter(x => x.key !== key);
  else l.qty = Math.min(10, qty);
  save(); renderCart();
}
const subtotal = () => cart.reduce((s, l) => s + priceFor(byHandle[l.handle], l.options) * l.qty, 0);
const count = () => cart.reduce((s, l) => s + l.qty, 0);

function thumbFor(p, options) {
  const label = options.Design || options.Colour || p.title;
  if (p.images && p.images.length) {
    const match = p.images.find(i => i.design && i.design === (options.Design || options.Colour)) || p.images[0];
    return `<img src="${ROOT}${esc(match.src)}" alt="">`;
  }
  return mockupSVG(p.garment, label, p.options.some(o => o.name === 'Design') ? {} : { text: 'From Scratch' });
}

/* ---------------- drawer ---------------- */
function renderCart() {
  $$('.cart-count').forEach(el => { el.textContent = count(); });
  const items = $('#cart-items');
  if (!items) return;
  const ship = DATA.site.shipping;
  if (!cart.length) {
    items.innerHTML = `<div class="empty">Your bag is empty.<br><br><a class="btn btn-line" href="${ROOT}shop${EXT}">Shop all</a></div>`;
    $('#cart-foot').hidden = true;
    return;
  }
  $('#cart-foot').hidden = false;
  items.innerHTML = cart.map(l => {
    const p = byHandle[l.handle];
    const opts = esc(Object.entries(l.options).map(([k, v]) => `${k}: ${v}`).join(' · '));
    return `<div class="line" data-key="${encodeURIComponent(l.key)}">
      <div class="thumb">${thumbFor(p, l.options)}</div>
      <div><div class="name">${esc(p.title)}</div><div class="opts">${opts}</div>
        <div class="qty"><button type="button" data-d="-1" aria-label="Decrease quantity">−</button><input type="number" min="1" max="10" value="${Number(l.qty) || 1}" aria-label="Quantity"><button type="button" data-d="1" aria-label="Increase quantity">+</button></div></div>
      <div class="right"><span class="price">${money(priceFor(p, l.options) * l.qty)}</span><button type="button" class="remove">Remove</button></div>
    </div>`;
  }).join('');
  const sub = subtotal();
  $('#cart-subtotal').textContent = money(sub);
  if (ship?.live) { requestQuote(); if (!ship.freeOver) { $('#ship-note').textContent = 'Shipping is Canada Post\'s price for your order\'s weight and address.'; return; } }
  else if (ship) { showFlatShipping(sub); if (!ship.freeOver) { $('#ship-note').textContent = ''; return; } }
  else { $('#ship-note').textContent = 'Shipping is calculated at checkout.'; return; }
  const left = ship.freeOver - sub;
  $('#ship-note').textContent = left > 0
    ? `You're ${money(left)} away from free shipping. Shipping and any taxes are calculated at checkout.`
    : `You've unlocked free shipping.`;
  $('#ship-bar').style.width = Math.min(100, (sub / ship.freeOver) * 100) + '%';
}

function openCart() { document.body.classList.add('cart-open'); $('#cart-drawer').setAttribute('aria-hidden', 'false'); $('#cart-close')?.focus(); }
function closeCart() { document.body.classList.remove('cart-open'); $('#cart-drawer').setAttribute('aria-hidden', 'true'); }

document.addEventListener('click', e => {
  const t = e.target;
  if (t.closest('[data-open-cart]')) { e.preventDefault(); openCart(); }
  if (t.closest('#cart-close') || t.classList.contains('scrim')) closeCart();
  const line = t.closest('.line');
  if (line) {
    const key = decodeURIComponent(line.dataset.key);
    const l = cart.find(x => x.key === key);
    if (t.closest('.remove')) setQty(key, 0);
    const d = t.closest('[data-d]');
    if (d && l) setQty(key, l.qty + Number(d.dataset.d));
  }
});
document.addEventListener('change', e => {
  const line = e.target.closest('.line');
  if (line && e.target.matches('input')) setQty(decodeURIComponent(line.dataset.key), parseInt(e.target.value, 10) || 0);
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeCart(); });

$('#menu-btn')?.addEventListener('click', () => {
  const nav = $('#nav'); const open = nav.classList.toggle('open');
  $('#menu-btn').setAttribute('aria-expanded', String(open));
});

/* ---------------- flat shipping price (same sums as lib/shipping.js; the server checks it again) ---------------- */
function showFlatShipping(sub) {
  const ship = DATA.site.shipping, out = $('#ship-amount'); if (!out) return;
  const country = $('#ship-country')?.value; const r = ship.rates?.[country]; if (!r) { out.textContent = ''; return; }
  try { localStorage.setItem(SHIP_KEY, JSON.stringify({ country, postal: '' })); } catch {}
  const contents = cart.reduce((g, l) => g + (byHandle[l.handle].grams || 0) * l.qty, 0);
  const box = ship.parcels.find(b => contents <= b.maxContents) || ship.parcels[ship.parcels.length - 1];
  const heavy = r.heavyPrice != null && contents + box.tare > ship.heavyOverGrams;
  const free = ship.freeOver && sub >= ship.freeOver;
  $('#ship-label').textContent = free ? 'Shipping' : (heavy ? 'Shipping (larger order)' : 'Shipping');
  out.textContent = free ? 'Free' : money(heavy ? r.heavyPrice : r.price);
  $('#ship-days') && ($('#ship-days').textContent = r.minDays ? `Arrives in ${r.minDays} to ${r.maxDays} business days, including making it.` : '');
}

/* ---------------- live shipping price ---------------- */
var SHIP_KEY = 'fs-ship-v1'; // var: renderCart can run before this line
const dest = () => ({ country: $('#ship-country')?.value || '', postal: ($('#ship-postal')?.value || '').trim() });
try { const d = JSON.parse(localStorage.getItem(SHIP_KEY) || 'null'); if (d && $('#ship-country')) { if ($('#ship-country').options && [...$('#ship-country').options].some(o => o.value === d.country)) $('#ship-country').value = d.country; if ($('#ship-postal')) $('#ship-postal').value = d.postal || ''; } } catch {}
var quoteTimer, quoteSeq = 0; // var: renderCart can run before this line
function requestQuote() {
  clearTimeout(quoteTimer);
  quoteTimer = setTimeout(async () => {
    const out = $('#ship-amount'); if (!out || !cart.length) return;
    const d = dest();
    try { localStorage.setItem(SHIP_KEY, JSON.stringify(d)); } catch {}
    const needsCode = d.country === 'CA' || d.country === 'US';
    if (needsCode && d.postal.replace(/\s/g, '').length < 5) { out.textContent = 'Enter your postal code'; return; }
    const seq = ++quoteSeq; out.textContent = 'Working it out…';
    try {
      const res = await fetch(ROOT + 'api/shipping-quote', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...d, items: cart.map(l => ({ handle: l.handle, options: l.options, qty: l.qty })) }) });
      const q = await res.json().catch(() => ({}));
      if (seq !== quoteSeq) return;
      if (!res.ok) { out.textContent = q.message || 'Not available'; return; }
      $('#ship-label').textContent = q.label || 'Shipping';
      out.textContent = q.amount === 0 ? 'Free' : money(q.amount);
    } catch { if (seq === quoteSeq) out.textContent = 'Shown at checkout'; }
  }, 400);
}
$('#ship-country')?.addEventListener('change', () => DATA.site.shipping?.live ? requestQuote() : renderCart());
$('#ship-postal')?.addEventListener('input', requestQuote);

/* ---------------- checkout ---------------- */
$('#checkout-btn')?.addEventListener('click', async () => {
  const btn = $('#checkout-btn'); const err = $('#checkout-error');
  err.textContent = ''; btn.disabled = true; btn.textContent = 'Opening secure checkout…';
  try {
    const res = await fetch(ROOT + 'api/checkout', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...dest(), items: cart.map(l => ({ handle: l.handle, options: l.options, qty: l.qty })) })
    });
    const out = await res.json().catch(() => ({}));
    if (res.ok && out.url) { window.location.href = out.url; return; }
    throw new Error(out.error === 'not_configured' || out.error === 'shipping_not_set'
      ? 'Online checkout isn\'t switched on yet. Please email us to order.'
      : (out.message || 'Checkout is unavailable right now. Please try again or email us.'));
  } catch (e) {
    const a = document.createElement('a');
    a.href = `mailto:${DATA.site.email}`; a.textContent = DATA.site.email;
    err.replaceChildren((e.message && !e.message.startsWith('Failed') && !e.message.includes('JSON') ? e.message : 'Checkout isn\'t available in this preview.') + ' ', a);
  } finally { btn.disabled = false; btn.textContent = 'Checkout'; }
});

/* ---------------- toast ---------------- */
function toast(msg) {
  let t = $('.toast');
  if (!t) { t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); document.body.append(t); }
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2200);
}

/* ---------------- product page ---------------- */
const pdp = $('#pdp');
if (pdp) {
  const p = byHandle[pdp.dataset.handle];
  const stage = $('#stage');
  const hasDesign = p.options.some(o => o.name === 'Design');
  const current = () => Object.fromEntries(p.options.map(o => {
    const sel = $(`[name="opt-${o.name}"]`, pdp);
    const val = sel?.tagName === 'SELECT' ? sel.value : $(`[name="opt-${o.name}"]:checked`, pdp)?.value;
    return [o.name, val];
  }));
  const stockFor = DATA.stock?.[p.handle];
  const keyOf = o => p.options.map(x => o[x.name]).join(' / ');
  const qtyOf = o => (!stockFor ? Infinity : (stockFor[keyOf(o)] ?? 0));
  // Sizes: sold out for the chosen design. Designs and colours: sold out when no size is left.
  const markAvailability = o => {
    if (!stockFor) return;
    p.options.forEach((opt, idx) => {
      const avail = v => Object.entries(stockFor).some(([k, q]) => q > 0 && k.split(' / ')[idx] === v);
      const sel = $(`select[name="opt-${opt.name}"]`, pdp);
      if (sel) [...sel.options].forEach(op => { op.textContent = op.value + (avail(op.value) ? '' : ' (sold out)'); });
      $$(`input[name="opt-${opt.name}"]`, pdp).forEach(inp => {
        const ok = opt.name === 'Size' ? qtyOf({ ...o, Size: inp.value }) > 0 : avail(inp.value);
        inp.disabled = !ok; if (!ok) inp.checked = false;
      });
    });
  };
  const paint = () => {
    markAvailability(current());
    const o = current();
    const complete = p.options.every(opt => o[opt.name]);
    if (p.priceBy && complete) $('#pdp-price').textContent = money(priceFor(p, o));
    const left = complete ? qtyOf(o) : Infinity;
    $('#add-btn').disabled = left <= 0;
    $('#add-btn').textContent = left <= 0 ? 'Sold out' : 'Add to bag';
    $('#pdp-notice').textContent = left > 0 && left <= 3 ? `Only ${left} left` : '';
    p.options.forEach(opt => { const s = $(`#val-${opt.name}`); if (s) s.textContent = o[opt.name] || ''; });
    if (p.images && p.images.length) {
      // Show the photo tagged with the chosen design or colour, if there is one.
      const pick = p.images.find(i => i.design && i.design === (o.Design || o.Colour));
      if (pick) stage.innerHTML = `<img src="${ROOT}${esc(pick.src)}" alt="${esc(pick.alt || p.title)}">`;
      return;
    }
    stage.innerHTML = mockupSVG(p.garment, o.Design || o.Colour || '', hasDesign ? {} : { text: 'From Scratch' });
  };
  // A design or colour chosen on a collection page arrives as ?d=... and is picked here.
  const wanted = new URLSearchParams(location.search).get('d');
  const wantedOpt = wanted && p.options.find(o => o.name !== 'Size' && o.values.includes(wanted));
  if (wantedOpt) {
    const sel = $(`select[name="opt-${wantedOpt.name}"]`, pdp);
    if (sel) sel.value = wanted;
    else {
      const inp = $$(`input[name="opt-${wantedOpt.name}"]`, pdp).find(i => i.value === wanted);
      if (inp) {
        inp.checked = true;
        const box = inp.closest('.swatches'), tile = inp.closest('label');
        if (box && tile) box.scrollTop = tile.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop - (box.clientHeight - tile.clientHeight) / 2;
      }
    }
  }
  pdp.addEventListener('change', e => { if (e.target.name?.startsWith('opt-')) paint(); });
  const qty = $('#qty');
  pdp.addEventListener('click', e => {
    const d = e.target.closest('[data-step]');
    if (d) qty.value = Math.max(1, Math.min(10, (parseInt(qty.value, 10) || 1) + Number(d.dataset.step)));
    const th = e.target.closest('.thumbs button');
    if (th) {
      $$('.thumbs button').forEach(b => b.setAttribute('aria-pressed', String(b === th)));
      stage.innerHTML = `<img src="${esc(th.dataset.src)}" alt="${esc(p.title)}">`;
    }
  });
  $('#add-form').addEventListener('submit', e => {
    e.preventDefault();
    const o = current();
    const missing = p.options.find(opt => !o[opt.name]);
    if (missing) { $('#pdp-notice').textContent = `Please choose a ${missing.name.toLowerCase()}.`; return; }
    if (qtyOf(o) < (parseInt(qty.value, 10) || 1)) { $('#pdp-notice').textContent = `Only ${qtyOf(o)} left in that option.`; return; }
    $('#pdp-notice').textContent = '';
    addToCart(p.handle, o, Math.max(1, Math.min(10, parseInt(qty.value, 10) || 1)));
    toast(`Added to your bag`);
    openCart();
  });
  paint();
}

/* Shop filters are plain links to one page per collection (no script needed). */

/* ---------------- forms (open the visitor's email app) ---------------- */
$$('form[data-mailto]').forEach(form => form.addEventListener('submit', e => {
  e.preventDefault();
  const fd = new FormData(form);
  const subject = form.dataset.subject + (fd.get('name') ? ` from ${fd.get('name')}` : '');
  const body = [...fd.entries()].map(([k, v]) => `${k[0].toUpperCase() + k.slice(1)}: ${v}`).join('\n\n');
  window.location.href = `mailto:${DATA.site.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  $('.form-done', form.parentElement)?.removeAttribute('hidden');
}));

/* ---------------- after checkout ---------------- */
if (document.body.dataset.page === 'success') { cart = []; save(); }

renderCart();
if (new URLSearchParams(location.search).get('cart') === 'open') openCart();

/* Collection buttons: on phones they scroll sideways, so bring the current one into view. */
{
  const cur = document.querySelector('.chips [aria-current="page"]');
  const row = cur && cur.parentElement;
  if (row && row.scrollWidth > row.clientWidth) row.scrollLeft = cur.offsetLeft - row.offsetLeft - 20;
}
