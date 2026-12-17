// In-page checks. `collectFindings` is serialised by Playwright and run inside
// the page (page.evaluate), so it must be self-contained: no imports, no
// closures over module scope. It returns raw measurements; run.mjs turns them
// into issues with severities.

export function collectFindings(opts) {
  const { minTarget = 44, scoutingMinTarget = 48, scoutingFormSelector = null } = opts || {};
  const vw = document.documentElement.clientWidth;
  const out = {
    viewport: { w: vw, h: window.innerHeight, docH: document.documentElement.scrollHeight },
    overflow: null, clipped: [], targets: [], charts: [], blank: [], loading: [], ranks: [],
    images: [], squeezed: [], text: '',
  };

  // ---------- helpers ----------
  const INTERACTIVE = 'button, a[href], input:not([type=hidden]), select, textarea, summary, [role=button], [role=checkbox], ' +
    '[role=radio], [role=switch], [role=combobox], [role=tab], [role=menuitem], [role=option], [role=slider], [role=spinbutton]';
  const styleOf = (el) => getComputedStyle(el);
  const isVisible = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return false;
    const cs = styleOf(el);
    if (cs.visibility === 'hidden' || cs.display === 'none' || Number(cs.opacity) === 0) return false;
    if (el.closest('[aria-hidden="true"], [hidden], [inert], .sr-only')) return false;
    return true;
  };
  const isSrOnly = (el) => {
    const r = el.getBoundingClientRect();
    const cs = styleOf(el);
    return (r.width <= 1 && r.height <= 1) || (cs.position === 'absolute' && cs.clip && cs.clip.startsWith('rect(0'));
  };
  const describe = (el) => {
    const parts = [];
    let e = el;
    for (let i = 0; e && e.nodeType === 1 && i < 4; i++, e = e.parentElement) {
      let s = e.tagName.toLowerCase();
      if (e.id && !/^(base-ui|radix|_r_)/.test(e.id)) { parts.unshift(`${s}#${e.id}`); break; }
      const slot = e.getAttribute('data-slot');
      const role = e.getAttribute('role');
      if (slot) s += `[data-slot=${slot}]`;
      else if (role) s += `[role=${role}]`;
      parts.unshift(s);
    }
    return parts.join(' > ');
  };
  const clean = (s) => String(s || '').trim().replace(/\s+/g, ' ');
  const textOf = (el) => clean(el.innerText || el.getAttribute('aria-label') || el.getAttribute('title') || el.getAttribute('placeholder') || el.value || '').slice(0, 80);
  /** Nearby label text, for icon-only controls (e.g. a stepper's "+" under "Fuel Scored"). */
  const nearbyLabel = (el) => {
    if (el.getAttribute('aria-label')) return clean(el.getAttribute('aria-label'));
    if (el.labels && el.labels.length) return clean(el.labels[0].innerText);
    if (el.id) { const l = document.querySelector(`label[for="${CSS.escape(el.id)}"]`); if (l) return clean(l.innerText); }
    // Walk up: a short ancestor text (e.g. a grid row "Use Trench") or a <label> in the same group.
    const own = clean(el.innerText);
    let e = el.parentElement;
    for (let i = 0; e && i < 4; i++, e = e.parentElement) {
      const t = clean(own ? clean(e.innerText).replace(own, '') : e.innerText);
      if (t && t.length <= 40 && !e.matches('form, [data-slot=card], [role=dialog]')) return t;
      const l = e.querySelector('label, [data-slot=label]');
      if (l && clean(l.innerText)) return clean(l.innerText).slice(0, 60);
    }
    return '';
  };
  /** lucide icons carry their name as a class (lucide-plus); used to name icon-only buttons. */
  const iconName = (el) => { const svg = el.querySelector('svg[class*="lucide-"]'); const m = svg && [...svg.classList].find((c) => c.startsWith('lucide-') && c !== 'lucide-icon'); return m ? m.slice(7) : ''; };
  /** Title of the nearest card/dialog/section, to say where something is. */
  const contextOf = (el) => {
    const box = el.closest('[role=dialog], [data-slot=card], section, form');
    if (!box) return '';
    const h = box.querySelector('[data-slot=card-title], [data-slot=dialog-title], h1, h2, h3, h4');
    return h ? clean(h.innerText).slice(0, 60) : '';
  };
  const rect = (el) => { const r = el.getBoundingClientRect(); return { x: Math.round(r.left + scrollX), y: Math.round(r.top + scrollY), w: Math.round(r.width), h: Math.round(r.height) }; };
  const clipsX = (el) => ['hidden', 'clip', 'auto', 'scroll'].includes(styleOf(el).overflowX);
  const hasClippingAncestorX = (el) => { for (let e = el.parentElement; e && e !== document.body; e = e.parentElement) if (clipsX(e)) return true; return false; };
  /** Nearest ancestor that hides overflow without letting you scroll to it. */
  const hidingAncestor = (el) => {
    for (let e = el; e && e !== document.body; e = e.parentElement) {
      if (e === el) { const cs = styleOf(e); if (['auto', 'scroll'].includes(cs.overflowX) || ['auto', 'scroll'].includes(cs.overflowY)) return null; continue; }
      const cs = styleOf(e);
      if (['auto', 'scroll'].includes(cs.overflowX) || ['auto', 'scroll'].includes(cs.overflowY)) return null; // scrollable: reachable
      if (['hidden', 'clip'].includes(cs.overflowX) || ['hidden', 'clip'].includes(cs.overflowY)) return e;
    }
    return null;
  };
  const inSvg = (el) => !!el.closest('svg');
  const ownTextNodes = (el) => [...el.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim());

  // ---------- 1. horizontal overflow ----------
  const sw = document.documentElement.scrollWidth;
  if (sw > vw + 1) {
    const culprits = [];
    for (const el of document.body.querySelectorAll('*')) {
      if (culprits.length >= 6) break;
      // Not isVisible(): an open dialog marks the page behind it aria-hidden/inert, but that
      // page still scrolls sideways.
      if (inSvg(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.right <= vw + 1 || r.width < 1 || r.height < 1) continue;
      const ecs = styleOf(el);
      if (ecs.visibility === 'hidden' || ecs.display === 'none') continue;
      if (hasClippingAncestorX(el)) continue;
      const p = el.parentElement;
      // Report where the overflow starts: the element sticks out of a parent that fits.
      if (p && p !== document.body && p.getBoundingClientRect().right > vw + 1) continue;
      culprits.push({ el: describe(el), text: textOf(el).slice(0, 50), right: Math.round(r.right), width: Math.round(r.width) });
    }
    out.overflow = { scrollWidth: sw, viewport: vw, culprits };
  }

  // ---------- 2. clipped text and clipped controls ----------
  const seenClip = new Set();
  for (const el of document.body.querySelectorAll('*')) {
    if (inSvg(el) || !ownTextNodes(el).length || !isVisible(el) || isSrOnly(el)) continue;
    const cs = styleOf(el);
    const text = clean(el.innerText);
    if (!text) continue;
    let kind = null;
    // Measure the text itself (Range) against the box that hides overflow: scrollWidth/Height
    // alone over-report (line-height slack, padding).
    const range = document.createRange();
    range.selectNodeContents(el);
    const tr = range.getBoundingClientRect();
    const er = el.getBoundingClientRect();
    const hidesX = ['hidden', 'clip'].includes(cs.overflowX) || cs.textOverflow === 'ellipsis';
    const hidesY = ['hidden', 'clip'].includes(cs.overflowY);
    if (tr.width > 0 && hidesX && el.scrollWidth > el.clientWidth + 1 && tr.right > er.right + 1) kind = cs.textOverflow === 'ellipsis' ? 'truncated' : 'clipped';
    else if (tr.height > 0 && hidesY && cs.display !== 'inline' && tr.bottom > er.bottom + 3) kind = 'clipped-vertical';
    if (!kind) {
      const anc = hidingAncestor(el);
      if (anc) {
        const ar = anc.getBoundingClientRect();
        if (tr.width > 0 && (tr.right > ar.right + 2 || tr.left < ar.left - 2 || tr.bottom > ar.bottom + 3)) kind = 'clipped-by-container';
      }
    }
    if (!kind) continue;
    const key = `${kind}|${text.slice(0, 40)}`;
    if (seenClip.has(key)) continue;
    seenClip.add(key);
    out.clipped.push({ kind, el: describe(el), text: text.slice(0, 80), context: contextOf(el), interactive: !!el.closest(INTERACTIVE), inHeader: !!el.closest('header'), title: el.getAttribute('title') || '', rect: rect(el), box: { scrollW: el.scrollWidth, clientW: el.clientWidth } });
  }
  // Controls that stick out of a container that hides overflow (e.g. a button cut off a card).
  for (const el of document.querySelectorAll(INTERACTIVE)) {
    if (!isVisible(el) || inSvg(el)) continue;
    const anc = hidingAncestor(el);
    if (!anc) continue;
    const r = el.getBoundingClientRect();
    const ar = anc.getBoundingClientRect();
    const cut = Math.max(r.right - ar.right, ar.left - r.left, r.bottom - ar.bottom, ar.top - r.top);
    if (cut <= 2) continue;
    const text = textOf(el) || nearbyLabel(el);
    out.clipped.push({ kind: 'control-clipped', el: describe(el), text, context: contextOf(el), interactive: true, cutPx: Math.round(cut), visiblePct: Math.max(0, Math.round(100 * (Math.min(r.right, ar.right) - Math.max(r.left, ar.left)) / r.width)), container: describe(anc), rect: rect(el) });
  }

  // ---------- 3. touch targets ----------
  const scoutingForm = scoutingFormSelector ? document.querySelector(scoutingFormSelector) : null;
  const counted = new Set();
  for (const el of document.querySelectorAll(INTERACTIVE)) {
    if (!isVisible(el)) continue;
    const parentTarget = el.parentElement?.closest(INTERACTIVE);
    if (parentTarget && counted.has(parentTarget)) continue; // nested: the outer one is the target
    counted.add(el);
    const cs = styleOf(el);
    // Inline links inside running text are exempt (WCAG 2.5.8 inline exception).
    if (el.tagName === 'A' && cs.display === 'inline' && clean(el.parentElement?.innerText).length > clean(el.innerText).length + 20) continue;
    let r = el.getBoundingClientRect();
    let { left, top, right, bottom } = r;
    // A checkbox/radio's hit area includes its <label>.
    const role = el.getAttribute('role') || el.type;
    if (['checkbox', 'radio', 'switch'].includes(role)) {
      const ids = [el.id, ...[...(el.parentElement?.querySelectorAll('input[id]') || [])].map((i) => i.id)].filter(Boolean);
      for (const id of ids) {
        for (const l of document.querySelectorAll(`label[for="${CSS.escape(id)}"]`)) {
          const lr = l.getBoundingClientRect();
          if (Math.abs(lr.top - top) < 40) { left = Math.min(left, lr.left); right = Math.max(right, lr.right); top = Math.min(top, lr.top); bottom = Math.max(bottom, lr.bottom); }
        }
      }
    }
    const w = right - left, h = bottom - top;
    const scouting = !!(scoutingForm && scoutingForm.contains(el));
    const need = scouting ? scoutingMinTarget : minTarget;
    if (w >= need - 0.5 && h >= need - 0.5) continue;
    const ownText = ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) ? '' : textOf(el);
    const tag = el.tagName.toLowerCase();
    out.targets.push({
      el: describe(el), text: ownText, icon: ownText ? '' : iconName(el), label: nearbyLabel(el), context: contextOf(el),
      role: el.getAttribute('role') || (tag === 'input' ? `input[${el.type}]` : tag), inHeader: !!el.closest('header'),
      w: Math.round(w), h: Math.round(h), scouting, disabled: !!(el.disabled || el.getAttribute('aria-disabled') === 'true' || el.hasAttribute('data-disabled')),
      rect: rect(el),
    });
  }

  // ---------- 4. charts ----------
  const containers = [...document.querySelectorAll('[data-slot=chart]')];
  for (const w of document.querySelectorAll('.recharts-wrapper')) if (!w.closest('[data-slot=chart]')) containers.push(w);
  for (const c of containers) {
    if (!isVisible(c) && c.getBoundingClientRect().height < 1) {
      out.charts.push({ el: describe(c), context: contextOf(c), kind: 'unknown', w: 0, h: 0, hasSvg: false, marks: 0, nonZeroMarks: 0, series: [], legend: [], xTicks: 0, yTicks: 0, smoothedLines: 0, clippedTicks: [] });
      continue;
    }
    const svg = c.querySelector('svg.recharts-surface');
    const cr = c.getBoundingClientRect();
    const kind = c.querySelector('.recharts-radar') ? 'radar' : c.querySelector('.recharts-line') ? 'line' : c.querySelector('.recharts-bar') ? 'bar' : c.querySelector('.recharts-pie') ? 'pie' : c.querySelector('.recharts-area') ? 'area' : 'unknown';
    // Legend entries with their swatch colour. Recharts' default legend, or shadcn's
    // ChartLegendContent (one div per item: a swatch div + label text). Recharts 3 may sort the
    // legend, so series are matched to it by colour, not by position.
    let legendItems = [...c.querySelectorAll('.recharts-legend-item')].map((n) => ({ name: clean(n.textContent), color: (n.querySelector('path, rect') && (getComputedStyle(n.querySelector('path, rect')).fill)) || '' }));
    const legendWrap = c.querySelector('.recharts-legend-wrapper');
    if (!legendItems.length && legendWrap?.firstElementChild) {
      legendItems = [...legendWrap.firstElementChild.children].map((n) => ({ name: clean(n.textContent), color: n.firstElementChild ? getComputedStyle(n.firstElementChild).backgroundColor : '' }));
    }
    legendItems = legendItems.filter((l) => l.name);
    const legend = legendItems.map((l) => l.name);
    const bbox = (n) => { try { const b = n.getBBox(); return b; } catch { return { width: 0, height: 0 }; } };
    // Recharts 3 draws tick labels in a separate z-index layer (.recharts-yAxis-tick-labels),
    // not inside .recharts-yAxis; match both layouts.
    const axisTicks = (a) => [...c.querySelectorAll(`.recharts-${a}Axis .recharts-cartesian-axis-tick-value, .recharts-${a}Axis-tick-labels .recharts-cartesian-axis-tick-value`)];
    const zeroTick = axisTicks('y').find((t) => clean(t.textContent) === '0');
    const zeroY = zeroTick ? zeroTick.getBoundingClientRect().top + zeroTick.getBoundingClientRect().height / 2 : null;
    const series = [];
    let marks = 0, nonZero = 0;
    // Recharts 3 draws line dots in their own z-index layer: one .recharts-line-dots group per
    // line, outside the .recharts-line group. Pair them up by order.
    const outerDotGroups = [...c.querySelectorAll('.recharts-line-dots')].filter((d) => !d.closest('.recharts-line'));
    let lineIndex = 0;
    for (const g of c.querySelectorAll('.recharts-bar, .recharts-line, .recharts-radar, .recharts-area, .recharts-pie')) {
      let n = 0, nz = 0, dotColor = '';
      if (g.classList.contains('recharts-bar')) {
        for (const p of g.querySelectorAll('.recharts-rectangle, .recharts-bar-rectangle path')) { n++; const b = bbox(p); if (b.width > 0.5 && b.height > 0.5) nz++; }
      } else if (g.classList.contains('recharts-line')) {
        let dots = [...g.querySelectorAll('.recharts-line-dots circle, circle.recharts-dot')];
        const outer = outerDotGroups[lineIndex++];
        if (!dots.length && outer) dots = [...outer.querySelectorAll('circle')];
        if (dots.length) dotColor = getComputedStyle(dots[0]).stroke;
        n = dots.length;
        if (zeroY !== null) nz = dots.filter((d) => Math.abs(d.getBoundingClientRect().top + d.getBoundingClientRect().height / 2 - zeroY) > 1.5).length;
        else { const ys = new Set(dots.map((d) => Math.round(d.getBoundingClientRect().top))); nz = ys.size > 1 ? n : 0; }
        if (!n) { const path = g.querySelector('.recharts-line-curve'); n = path ? 1 : 0; nz = path && bbox(path).height > 0.5 ? 1 : 0; }
      } else {
        for (const p of g.querySelectorAll('path, polygon')) { n++; const b = bbox(p); if (b.width > 0.5 && b.height > 0.5) nz++; }
      }
      marks += n; nonZero += nz;
      // A selector list matches in document order, so try specific selectors one at a time
      // (.recharts-radar-polygon is a <g>; its computed fill is the default black).
      let paint = null;
      for (const sel of ['.recharts-line-curve', '.recharts-radar-polygon path', '.recharts-rectangle', '.recharts-bar-rectangle path', 'path[fill]:not([fill="none"])', 'path[stroke]', 'path']) { paint = g.querySelector(sel); if (paint) break; }
      let color = '';
      if (paint) { const ps = getComputedStyle(paint); color = g.classList.contains('recharts-line') ? ps.stroke : (ps.fill && ps.fill !== 'none' ? ps.fill : ps.stroke); }
      if (!color || (dotColor && g.classList.contains('recharts-line'))) color = dotColor || color;
      series.push({ kind: [...g.classList].find((k) => k.startsWith('recharts-') && k !== 'recharts-layer')?.slice(9) || '?', marks: n, nonZeroMarks: nz, color });
    }
    const unmatched = [...legendItems];
    for (const s of series) {
      const i = unmatched.findIndex((l) => l.color && s.color && l.color === s.color);
      if (i !== -1) s.name = unmatched.splice(i, 1)[0].name;
    }
    for (const s of series) if (!s.name) s.name = unmatched.length ? unmatched.shift().name : '?';
    // A series is "empty" when it draws nothing above zero while another series does.
    for (const s of series) s.zero = s.nonZeroMarks === 0;
    const smoothedLines = [...c.querySelectorAll('.recharts-line-curve')].filter((p) => /[CcSsQq]/.test(p.getAttribute('d') || '')).length;
    const sr = svg ? svg.getBoundingClientRect() : cr;
    const clippedTicks = [];
    for (const t of c.querySelectorAll('.recharts-cartesian-axis-tick-value, .recharts-polar-angle-axis-tick-value')) {
      const tr = t.getBoundingClientRect();
      if (tr.width && (tr.left < sr.left - 1 || tr.right > sr.right + 1 || tr.top < sr.top - 1 || tr.bottom > sr.bottom + 1)) clippedTicks.push(clean(t.textContent));
    }
    out.charts.push({
      el: describe(c), context: contextOf(c), kind, w: Math.round(cr.width), h: Math.round(cr.height), hasSvg: !!svg && sr.width > 0 && sr.height > 0,
      marks, nonZeroMarks: nonZero, series, legend,
      xTicks: axisTicks('x').length,
      yTicks: axisTicks('y').length,
      yTickLabels: axisTicks('y').map((t) => clean(t.textContent)),
      smoothedLines, clippedTicks: clippedTicks.slice(0, 8),
    });
  }

  // ---------- 5. ranks ("Rank 3 of 24", "3rd of 24") ----------
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const seenRank = new Set();
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const host = n.parentElement;
    if (!host || !isVisible(host)) continue;
    const t = clean(host.innerText || n.textContent);
    const m = t.match(/\bRank\s+(\d+)\s+of\s+(\d+)\b/i) || t.match(/\b(\d+)(?:st|nd|rd|th)\s+of\s+(\d+)\b/i);
    if (!m || seenRank.has(host)) continue;
    seenRank.add(host);
    // The stat's label is the nearest uppercase caption in the same stat box.
    const box = host.parentElement;
    const label = box ? clean([...box.querySelectorAll('div, span')].map((d) => d !== host && !d.contains(host) && /uppercase/.test(d.className) ? d.innerText : '').find(Boolean)) : '';
    out.ranks.push({ text: m[0], n: Number(m[1]), of: Number(m[2]), format: /rank/i.test(m[0]) ? 'rank-n-of-m' : 'ordinal', label, context: contextOf(host), el: describe(host) });
  }

  // ---------- 6. stuck loading / blank areas / broken images ----------
  for (const el of document.body.querySelectorAll('*')) {
    if (!ownTextNodes(el).length || !isVisible(el)) continue;
    const t = clean(el.innerText);
    if (/^(Loading\b.*|Verifying authentication.*|Redirecting to (login|dashboard).*)$/i.test(t) && t.length < 60) out.loading.push({ el: describe(el), text: t, context: contextOf(el) });
  }
  for (const card of document.querySelectorAll('[data-slot=card-content], [data-slot=card]')) {
    if (!isVisible(card)) continue;
    const r = card.getBoundingClientRect();
    if (r.height < 100) continue;
    const hasContent = clean(card.innerText).length > 0 || card.querySelector('svg, img, canvas, video, input, textarea, select, [role=img]');
    if (!hasContent) out.blank.push({ el: describe(card), context: contextOf(card), rect: rect(card) });
  }
  const main = [...document.body.children].map((c) => clean(c.innerText)).join(' ');
  out.text = main.slice(0, 4000);
  for (const img of document.querySelectorAll('img')) {
    if (!isVisible(img)) continue;
    if (img.complete && img.naturalWidth === 0) out.images.push({ el: describe(img), alt: img.alt, src: img.currentSrc || img.src, context: contextOf(img) });
  }

  // ---------- 7. squeezed layouts (e.g. chips forced one per line) ----------
  for (const el of document.querySelectorAll('*')) {
    if (inSvg(el)) continue;
    const cs = styleOf(el);
    if (cs.display !== 'flex' || cs.flexWrap !== 'wrap' || cs.flexDirection !== 'row' || el.children.length < 3 || !isVisible(el)) continue;
    const kids = [...el.children].filter(isVisible);
    if (kids.length < 3) continue;
    const tops = new Set(kids.map((k) => Math.round(k.getBoundingClientRect().top)));
    const widest = Math.max(...kids.map((k) => k.getBoundingClientRect().width));
    const w = el.getBoundingClientRect().width;
    if (tops.size === kids.length && w < widest * 2) {
      out.squeezed.push({ kind: 'wrap', el: describe(el), context: contextOf(el), items: kids.length, width: Math.round(w), sample: kids.slice(0, 4).map((k) => clean(k.innerText)).join(' | '), rect: rect(el) });
    }
  }
  for (const el of document.body.querySelectorAll('*')) {
    if (inSvg(el) || !ownTextNodes(el).length || !isVisible(el)) continue;
    const words = clean(el.innerText).split(' ');
    if (words.length < 3 || words.length > 8) continue;
    const r = document.createRange();
    r.selectNodeContents(el);
    const lines = new Set([...r.getClientRects()].map((x) => Math.round(x.top)));
    // About one word per line (e.g. "2 Major, / 0 / Yellow" in a 60px column).
    if (lines.size >= 3 && lines.size >= words.length - 1 && el.getBoundingClientRect().width < 140) {
      out.squeezed.push({ kind: 'text', el: describe(el), context: contextOf(el), items: words.length, width: Math.round(el.getBoundingClientRect().width), sample: clean(el.innerText), rect: rect(el) });
    }
  }
  return out;
}
