/**
 * The in-page measurement battery for the runtime design lane.
 *
 * `scripts/slop-audit.mjs` drives the product; this file owns what is read
 * out of a rendered frame. Keeping the expressions here means the audit, the
 * mutation check and the unit falsifiers all measure the same thing — a
 * falsifier that re-implements a measurement proves nothing about the audit.
 *
 * Every value returned here is plain JSON. Nothing is judged in the page: a
 * measurement is a number, the law is applied in `design-evidence.mjs`.
 */
import { DEFAULT_PALETTE } from './slop-patterns.mjs';

/** The frame is ready when the splash is gone, the watch has text and the map has a canvas. */
export const READY = `(() => {
  const splash = document.querySelector('.atlas-loading-screen');
  const splashGone = !splash || splash.classList.contains('loaded') || getComputedStyle(splash).display === 'none';
  const watch = document.querySelector('.atlas-watch');
  const watchFilled = !!watch && watch.textContent.trim().length > 0;
  const canvas = document.querySelector('canvas.maplibregl-canvas');
  return { ready: splashGone && watchFilled && !!canvas };
})()`;

/**
 * The per-case battery. Returns one entry per registry property this lane
 * measures, plus the two the map law needs.
 */
export function measureExpression() {
  return `(() => {
    const DEFAULT_PALETTE = ${JSON.stringify(DEFAULT_PALETTE)};
    const vw = innerWidth, vh = innerHeight;
    const de = document.documentElement;
    const all = [...document.querySelectorAll('body *')];

    // A closed <details> keeps its children laid out, so a size check alone
    // reports controls the reader cannot see. checkVisibility follows the whole
    // ancestor chain, including content-visibility.
    const shown = (el) => {
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return false;
      if (typeof el.checkVisibility === 'function') {
        return el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
      }
      const cs = getComputedStyle(el);
      return cs.display !== 'none' && cs.visibility !== 'hidden' && cs.opacity !== '0';
    };

    // The map library ships its own controls. They are part of the frame the
    // reader sees, so they are measured — but tagged, so a finding against
    // vendor chrome is never reported as a finding against this project.
    const vendor = (el) => !!el.closest('[class*="maplibregl-ctrl"], .maplibregl-popup');

    const describe = (el) => {
      const r = el.getBoundingClientRect();
      const id = el.id ? '#' + el.id : '';
      const cls = typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\\s+/)[0] : '';
      return { node: el.tagName.toLowerCase() + id + cls, box: Math.round(r.width) + 'x' + Math.round(r.height), vendor: vendor(el) };
    };
    const interactive = all.filter((el) =>
      el.matches('a[href],button,input,select,textarea,summary,[role="button"],[tabindex]:not([tabindex="-1"])') && shown(el));

    // SP-01 — the page must not scroll sideways.
    const overflowX = de.scrollWidth - vw;

    // SP-02 — how many screens the page costs.
    const viewportHeights = Number((de.scrollHeight / vh).toFixed(2));

    // SP-04 — an interactive whose centre is covered by something else.
    // The map canvas is judged by how much of it is visible (below), not by one point.
    const occluded = interactive.filter((el) => {
      if (el.matches('canvas.maplibregl-canvas')) return false;
      const r = el.getBoundingClientRect();
      if (r.bottom < 0 || r.top > vh || r.right < 0 || r.left >= vw) return false;
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return top && !el.contains(top) && !top.contains(el);
    }).map((el) => {
      const r = el.getBoundingClientRect();
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return { ...describe(el), by: describe(top) };
    });

    // SP-05 — the stacking values actually in force.
    const zValues = new Set();
    for (const el of all) {
      if (!shown(el)) continue;
      const cs = getComputedStyle(el);
      if (cs.position === 'static') continue;
      const z = cs.zIndex;
      if (z && z !== 'auto') zValues.add(z);
    }

    // SP-06 — a container whose last row holds a single item beside empty
    // cells. N items in C columns leave N % C on the last row; when that is
    // one, the last item strands. Rows are grouped by vertical overlap, not by
    // top edge: items on one line can sit at different tops. A deliberate span
    // is not a strand, so an item wider than one and a half columns is read as
    // designed.
    const orphanRows = [];
    for (const el of all) {
      if (!shown(el) || vendor(el)) continue;
      const cs = getComputedStyle(el);
      const isGrid = cs.display === 'grid' || cs.display === 'inline-grid';
      const isWrap = (cs.display === 'flex' || cs.display === 'inline-flex') && cs.flexWrap === 'wrap';
      if (!isGrid && !isWrap) continue;
      const kids = [...el.children].filter((kid) => shown(kid) &&
        !['absolute', 'fixed'].includes(getComputedStyle(kid).position))
        .map((kid) => kid.getBoundingClientRect())
        .sort((a, b) => a.top - b.top);
      if (kids.length < 2) continue;
      const rows = [];
      for (const rect of kids) {
        const row = rows[rows.length - 1];
        if (row && rect.top < row.bottom - 1) {
          row.items.push(rect);
          row.bottom = Math.max(row.bottom, rect.bottom);
        } else {
          rows.push({top: rect.top, bottom: rect.bottom, items: [rect]});
        }
      }
      if (rows.length < 2) continue;
      const columns = Math.max(...rows.map((row) => row.items.length));
      const last = rows[rows.length - 1];
      if (columns < 2 || last.items.length !== 1) continue;
      const previous = rows[rows.length - 2].items.map((rect) => rect.width).sort((a, b) => a - b);
      const columnWidth = previous[Math.floor(previous.length / 2)];
      if (last.items[0].width > columnWidth * 1.5) continue;
      orphanRows.push({ ...describe(el), columns, rows: rows.length, items: kids.length, lastRow: 1 });
    }

    // SP-07 — content wider than the box that holds it.
    const blowouts = all.filter((el) => {
      if (!shown(el)) return false;
      const cs = getComputedStyle(el);
      return el.scrollWidth > el.clientWidth + 1 && cs.overflowX === 'visible';
    }).slice(0, 12).map(describe);

    // SP-11 — media painted at an aspect ratio its source does not have.
    const mediaRatios = [];
    for (const el of all) {
      if (!shown(el) || vendor(el)) continue;
      if (!el.matches('img,video,svg,iframe,canvas')) continue;
      if (el.matches('canvas.maplibregl-canvas')) continue;
      const r = el.getBoundingClientRect();
      const tag = el.tagName.toLowerCase();
      const natural = tag === 'img' ? { w: el.naturalWidth, h: el.naturalHeight }
        : tag === 'video' ? { w: el.videoWidth, h: el.videoHeight }
        : tag === 'svg' && el.viewBox?.baseVal?.width ? { w: el.viewBox.baseVal.width, h: el.viewBox.baseVal.height }
        : null;
      if (!natural || !natural.w || !natural.h || !r.height) {
        mediaRatios.push({ ...describe(el), measured: false });
        continue;
      }
      const source = natural.w / natural.h, rendered = r.width / r.height;
      mediaRatios.push({ ...describe(el), measured: true,
        source: Number(source.toFixed(3)), rendered: Number(rendered.toFixed(3)),
        drift: Number(Math.abs(rendered / source - 1).toFixed(3)) });
    }

    // SP-03 / SP-09 — the section model: identity and container width. A
    // section must carry words, so the map canvas (which the map library gives
    // role="region") is not mistaken for a content section.
    const sections = [...document.querySelectorAll('section, [role="region"]')]
      .filter((el) => shown(el) && !vendor(el) && !el.matches('canvas') && (el.innerText || '').trim().length > 0)
      .map((el) => {
        const cs = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        const words = (el.innerText || '').toLowerCase().split(/[^\\p{L}\\p{N}]+/u).filter(Boolean);
        return {
          ...describe(el),
          words: [...new Set(words)].slice(0, 400),
          wordCount: words.length,
          maxWidth: cs.maxWidth,
          width: Math.round(r.width),
          left: Math.round(r.left),
        };
      });

    // SP-13 — a control the reader cannot reach. An off-screen control that
    // comes into view when focused is the skip-link pattern, not a defect, so
    // it is measured by focusing it rather than assumed.
    const unreachable = [];
    const focusRevealed = [];
    const previouslyFocused = document.activeElement;
    for (const el of interactive) {
      const r = el.getBoundingClientRect();
      const offScreen = r.right <= 0 || r.left >= vw || r.bottom <= 0 || r.top >= vh;
      const inert = getComputedStyle(el).pointerEvents === 'none';
      if (!offScreen && !inert) continue;
      if (offScreen) {
        try { el.focus({ preventScroll: true }); } catch { /* not focusable */ }
        const after = el.getBoundingClientRect();
        // Focus must bring the control into view on both axes: a control parked
        // off the left edge is still unreachable when focus only proves it has
        // a height.
        const nowVisible = after.width > 0 && after.height > 0 &&
          after.bottom > 0 && after.top < vh && after.right > 0 && after.left < vw;
        if (nowVisible) { focusRevealed.push(describe(el)); continue; }
      }
      unreachable.push(describe(el));
    }
    // Put focus back exactly: focusing <body> does not blur, so without this the
    // probe itself leaves a skip link on screen and reports it as an occluder.
    if (previouslyFocused && previouslyFocused !== document.body && typeof previouslyFocused.focus === 'function') {
      try { previouslyFocused.focus({ preventScroll: true }); } catch { /* ignore */ }
    } else if (document.activeElement && document.activeElement !== document.body) {
      document.activeElement.blur();
    }

    // SP-18 — the distinct spacing values this project's own CSS uses. The
    // guide counts values, not property-qualified pairs: one 8px used for four
    // properties is one value on the scale, not four.
    //
    // Computed auto margins are layout results, not authored spacing:
    // margin:0 auto centers .atlas-watch, and the used px varies with the
    // viewport (146px at 768px wide). Read the specified value back from the
    // cascade so a centered box is not reported as a typed 146px. Documented
    // instrument limit: the winner is the last matching declaration in order,
    // ignoring specificity, !important and cascade layers — a hypothetical
    // specificity inversion could misread one element. No live instance: the
    // six auto declarations in this tree have no competing non-auto margin.
    // A misread still flags the value rather than hiding the finding class.
    const marginDecls = [];
    const collectMarginRules = (rules) => {
      for (const rule of rules) {
        if (rule.cssRules && rule.cssRules.length) {
          if (rule.conditionText && !matchMedia(rule.conditionText).matches) continue;
          collectMarginRules(rule.cssRules);
        }
        if (typeof rule.selectorText !== 'string' || !rule.style) continue;
        const style = rule.style;
        for (let i = 0; i < style.length; i += 1) {
          const raw = style[i];
          const val = style.getPropertyValue(raw).trim();
          if (raw === 'margin') {
            const toks = val.match(/calc\\([^)]*\\)|\\S+/g) || [];
            if (!toks.length) continue;
            const horiz = toks.length === 1 ? toks[0] : toks[1];
            const left = toks.length === 4 ? toks[3] : horiz;
            marginDecls.push({ sel: rule.selectorText, side: 'right', auto: horiz === 'auto' });
            marginDecls.push({ sel: rule.selectorText, side: 'left', auto: left === 'auto' });
          } else if (raw === 'margin-left' || raw === 'margin-right' || raw === 'margin-inline-start' || raw === 'margin-inline-end') {
            marginDecls.push({ sel: rule.selectorText, prop: raw, auto: val === 'auto' });
          }
        }
      }
    };
    for (const sheet of document.styleSheets) {
      try { collectMarginRules(sheet.cssRules); } catch { /* cross-origin sheet */ }
    }
    const specifiedMarginAuto = (el, prop, direction) => {
      const inlineVal = prop === 'marginLeft' ? el.style.marginLeft : el.style.marginRight;
      if (inlineVal === 'auto') return true;
      const want = prop === 'marginLeft' ? 'left' : 'right';
      let winner = null;
      for (const entry of marginDecls) {
        let side = entry.side || null;
        if (!side) {
          if (entry.prop === 'margin-left') side = 'left';
          else if (entry.prop === 'margin-right') side = 'right';
          else if (entry.prop === 'margin-inline-start') side = direction === 'rtl' ? 'right' : 'left';
          else if (entry.prop === 'margin-inline-end') side = direction === 'rtl' ? 'left' : 'right';
        }
        if (side !== want) continue;
        try { if (el.matches(entry.sel)) winner = entry.auto; } catch { /* selector outside el.matches */ }
      }
      return winner === true;
    };
    const spacing = new Set();
    const spacingDetails = new Map();
    for (const el of all) {
      if (!shown(el) || vendor(el)) continue;
      const cs = getComputedStyle(el);
      for (const prop of ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft',
        'marginTop', 'marginRight', 'marginBottom', 'marginLeft', 'rowGap', 'columnGap']) {
        const v = cs[prop];
        if (!v || v === '0px' || v === 'normal') continue;
        if ((prop === 'marginLeft' || prop === 'marginRight') && specifiedMarginAuto(el, prop, cs.direction)) continue;
        spacing.add(v);
        const px = parseFloat(v);
        if (Number.isInteger(px) && px % 4 !== 0) {
          const node = describe(el).node;
          spacingDetails.set(node + ' ' + prop + ' ' + v, {node, property:prop, value:v});
        }
      }
    }

    // ST-01 / ST-09 — the colour tokens this project declares, and how many of
    // them are a framework default nobody chose. Rules are walked recursively
    // so a token declared inside @media or @layer is counted, and the text is
    // parsed rather than iterated so custom properties are never missed.
    const hexOf = (value) => {
      const v = value.trim().toLowerCase();
      if (/^#[0-9a-f]{6}$/.test(v)) return v;
      if (/^#[0-9a-f]{3}$/.test(v)) return '#' + [...v.slice(1)].map((c) => c + c).join('');
      const rgb = v.match(/^rgba?\\(([^)]+)\\)$/);
      if (!rgb) return null;
      const parts = rgb[1].split(',').map((part) => parseFloat(part));
      if (parts.length < 3 || parts.slice(0, 3).some((n) => !Number.isFinite(n))) return null;
      return '#' + parts.slice(0, 3).map((n) => Math.round(n).toString(16).padStart(2, '0')).join('');
    };
    const tokens = { total: 0, defaults: [] };
    const collect = (rules) => {
      for (const rule of rules) {
        // A style rule carries cssRules too since CSS nesting landed, so the
        // walk must recurse on content and still read the rule's own text.
        if (rule.cssRules && rule.cssRules.length) collect(rule.cssRules);
        if (typeof rule.selectorText !== 'string' || !rule.cssText || !rule.cssText.includes('--')) continue;
        for (const [, name, value] of rule.cssText.matchAll(/--([\\w-]+)\\s*:\\s*([^;}]+)/g)) {
          const hex = hexOf(value);
          if (!hex) continue;
          tokens.total += 1;
          if (DEFAULT_PALETTE.includes(hex)) {
            tokens.defaults.push({ property: '--' + name, value: hex, rule: rule.selectorText });
          }
        }
      }
    };
    for (const sheet of document.styleSheets) {
      try { collect(sheet.cssRules); } catch { /* cross-origin sheet */ }
    }
    // §10.3 concerns painted colors. Keep the declaration inventory for
    // diagnostics and read the distinct, visible chrome colors separately.
    const canvasColor = new OffscreenCanvas(1, 1).getContext('2d', {willReadFrequently:true});
    const resolved = new Map();
    const paintedColors = new Map();
    for (const el of all) {
      if (!shown(el) || vendor(el)) continue;
      const cs = getComputedStyle(el);
      const properties = ['backgroundColor'];
      if ([...el.childNodes].some(node => node.nodeType === 3 && node.textContent.trim()) ||
          el.matches('input,select,textarea')) properties.push('color');
      for (const side of ['Top','Right','Bottom','Left']) {
        if (parseFloat(cs['border' + side + 'Width']) > 0) properties.push('border' + side + 'Color');
      }
      for (const property of properties) {
        const value = cs[property];
        if (!resolved.has(value)) {
          canvasColor.clearRect(0, 0, 1, 1);
          canvasColor.fillStyle = value;
          canvasColor.fillRect(0, 0, 1, 1);
          const rgba = canvasColor.getImageData(0, 0, 1, 1).data;
          const hex = rgba[3] ? '#' + [...rgba.slice(0, 3)].map(channel => channel.toString(16).padStart(2, '0')).join('') : null;
          resolved.set(value, hex);
        }
        const hex = resolved.get(value);
        if (hex && !paintedColors.has(hex)) paintedColors.set(hex, {value:hex, property, node:describe(el).node});
      }
    }
    tokens.painted = {
      total:paintedColors.size,
      defaults:[...paintedColors.values()].filter(color => DEFAULT_PALETTE.includes(color.value)),
    };

    // ST-03 — glass on how many surfaces.
    const glass = all.filter((el) => shown(el) && !vendor(el) && getComputedStyle(el).backdropFilter !== 'none').length;

    // ST-04 — the radii actually in force. This project's law is zero, except
    // a true circle.
    const radii = {};
    for (const el of all) {
      if (!shown(el) || vendor(el)) continue;
      const r = getComputedStyle(el).borderTopLeftRadius;
      if (r && r !== '0px') radii[r] = (radii[r] || 0) + 1;
    }

    // AX-02 — targets below the 24px floor.
    const small = interactive.filter((el) => {
      const r = el.getBoundingClientRect();
      return r.width < 24 || r.height < 24;
    }).map(describe);

    // AX-05 — a control with no accessible name.
    const unnamed = interactive.filter((el) => {
      const name = (el.getAttribute('aria-label') || el.getAttribute('title') || el.textContent || '').trim();
      return !name;
    }).map(describe);

    // AX-07 — line height per script, as a ratio of the font size. Only text
    // that actually wraps is judged: a one-line label may sit at 1.0 without
    // clipping anything, and counting it would bury the real signal.
    const scripts = {};
    for (const el of all) {
      if (!shown(el) || vendor(el)) continue;
      const text = [...el.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim())
        .map((n) => n.textContent).join(' ').trim();
      if (!text) continue;
      const range = document.createRange();
      range.selectNodeContents(el);
      const lines = new Set([...range.getClientRects()].map((rect) => Math.round(rect.top))).size;
      if (lines < 2) continue;
      const cs = getComputedStyle(el);
      const size = parseFloat(cs.fontSize);
      if (!size) continue;
      const ratio = Number((parseFloat(cs.lineHeight) / size).toFixed(2));
      if (!Number.isFinite(ratio)) continue;
      const script = /[\\u0980-\\u09FF]/.test(text) ? 'bengali' : /[A-Za-z]/.test(text) ? 'latin' : null;
      if (!script) continue;
      scripts[script] = scripts[script] || {};
      scripts[script][ratio] = (scripts[script][ratio] || 0) + 1;
    }

    // ST-05 / three-size law — the families and sizes actually painted by this
    // project's own text, vendor chrome excluded.
    const families = {}, sizes = {};
    for (const el of all) {
      if (!shown(el) || vendor(el)) continue;
      if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
      const cs = getComputedStyle(el);
      const fam = cs.fontFamily.split(',')[0].replace(/["']/g, '').trim();
      families[fam] = (families[fam] || 0) + 1;
      sizes[cs.fontSize] = (sizes[cs.fontSize] || 0) + 1;
    }

    // Map law — share of the first screen where the map itself is what the reader sees.
    // A 24×24 point grid over the viewport; a point counts when the map canvas is on top.
    const canvas = document.querySelector('canvas.maplibregl-canvas');
    let mapPoints = 0;
    for (let i = 0; i < 24; i += 1) for (let j = 0; j < 24; j += 1) {
      const hit = document.elementFromPoint((i + 0.5) * vw / 24, (j + 0.5) * vh / 24);
      if (canvas && hit === canvas) mapPoints += 1;
    }
    const mapShare = Number((mapPoints / 576).toFixed(3));

    // SP-14 — whether there is anything to scroll at all.
    const scrollRange = { scrollHeight: de.scrollHeight, innerHeight: vh, scrollable: de.scrollHeight - vh > 1 };

    return {
      viewport: { width: vw, height: vh },
      mapShare,
      fontCensus: { families, sizes },
      // Families painted that this page never loaded: a browser default leaking through.
      foreignFamilies: Object.keys(families).filter((f) =>
        ![...document.fonts].some((face) => face.family.replace(/["']/g, '') === f)),
      overflowX,
      viewportHeights,
      occludedInteractives: occluded,
      zIndexes: [...zValues].sort((a, b) => Number(a) - Number(b)),
      orphanRows,
      blowouts,
      mediaRatios,
      sections,
      tokenInventory: tokens,
      unreachableControls: unreachable,
      focusRevealedControls: focusRevealed,
      distinctSpacing: [...spacing].sort(),
      spacingDetails: [...spacingDetails.values()],
      glassShare: glass,
      radiiHistogram: radii,
      smallTargets: small,
      unnamedControls: unnamed,
      scriptLineHeight: scripts,
      scrollRange,
      interactiveCount: interactive.length,
    };
  })()`;
}

/** The light battery a width sweep repeats: what a responsive phantom breaks. */
export const SWEEP_MEASURE = `(() => {
  const vw = innerWidth, vh = innerHeight, de = document.documentElement;
  const shown = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return false;
    return typeof el.checkVisibility === 'function'
      ? el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })
      : getComputedStyle(el).display !== 'none';
  };
  const vendor = (el) => !!el.closest('[class*="maplibregl-ctrl"], .maplibregl-popup');
  const name = (el) => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') +
    (typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\\s+/)[0] : '');
  const interactive = [...document.querySelectorAll('body *')].filter((el) =>
    el.matches('a[href],button,input,select,textarea,summary,[role="button"],[tabindex]:not([tabindex="-1"])') && shown(el));
  const occluded = interactive.filter((el) => {
    if (el.matches('canvas.maplibregl-canvas') || vendor(el)) return false;
    const r = el.getBoundingClientRect();
    if (r.bottom < 0 || r.top > vh || r.right < 0 || r.left >= vw) return false;
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return top && !el.contains(top) && !top.contains(el);
  }).map(name);
  const unreachable = [];
  const previouslyFocused = document.activeElement;
  for (const el of interactive) {
    if (vendor(el)) continue;
    const r = el.getBoundingClientRect();
    const offScreen = r.right <= 0 || r.left >= vw || r.bottom <= 0 || r.top >= vh;
    const inert = getComputedStyle(el).pointerEvents === 'none';
    if (!offScreen && !inert) continue;
    if (offScreen) {
      // The same exemption the full battery applies: a control that focus
      // brings into view is the skip-link pattern, not a phantom.
      try { el.focus({ preventScroll: true }); } catch { /* not focusable */ }
      const after = el.getBoundingClientRect();
      const nowVisible = after.width > 0 && after.height > 0 &&
        after.bottom > 0 && after.top < vh && after.right > 0 && after.left < vw;
      if (nowVisible) continue;
    }
    unreachable.push(name(el));
  }
  if (previouslyFocused && previouslyFocused !== document.body && typeof previouslyFocused.focus === 'function') {
    try { previouslyFocused.focus({ preventScroll: true }); } catch { /* ignore */ }
  } else if (document.activeElement && document.activeElement !== document.body) {
    document.activeElement.blur();
  }
  const blowouts = [...document.querySelectorAll('body *')].filter((el) => shown(el) && !vendor(el) &&
    el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX === 'visible').slice(0, 6).map(name);
  return { width: vw, overflowX: de.scrollWidth - vw, occluded, unreachable, blowouts };
})()`;

/** Text enlargement for preflight and synthetic DOM plants for the browser mutation check. */
export const STRESS_APPLY = {
  'long-string': `(() => {
    const token = 'x'.repeat(200);
    for (const el of document.querySelectorAll('body *')) {
      const text = [...el.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim());
      if (text.length !== 1) continue;
      el.dataset.stressOriginal = text[0].textContent;
      text[0].textContent = token;
    }
    return true;
  })()`,
  'enlarged-text': `(() => {
    const style = document.createElement('style');
    style.id = 'stress-enlarged';
    style.textContent = ':root {--text-display:48px !important;--text-body:26px !important;--text-micro:22px !important;}';
    document.documentElement.appendChild(style);
    return true;
  })()`,
  'empty-list': `(() => {
    for (const el of document.querySelectorAll('ul,ol,tbody,[role="list"]')) {
      if (!el.children.length) continue;
      el.dataset.stressEmptied = '1';
      for (const kid of [...el.children]) kid.remove();
    }
    return true;
  })()`,
};

/** Geometry after a stress state: what broke, and whether the frame kept its shape. */
export const STRESS_MEASURE = `(() => {
  const vw = innerWidth, vh = innerHeight, de = document.documentElement;
  const shown = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return false;
    return typeof el.checkVisibility === 'function'
      ? el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })
      : getComputedStyle(el).display !== 'none';
  };
  const vendor = (el) => !!el.closest('[class*="maplibregl-ctrl"], .maplibregl-popup');
  const name = (el) => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') +
    (typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\\s+/)[0] : '');
  const scope = document.querySelector('dialog[open]') || document.body;
  const clipped = [...scope.querySelectorAll('*')].filter((el) => shown(el) && !vendor(el) &&
    el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX === 'visible').slice(0, 12).map(name);
  // A container that collapses to nothing is invisible by definition, so the
  // emptied list is judged on its box, not on whether it still renders.
  const collapsed = [...document.querySelectorAll('[data-stress-emptied]')]
    .filter((el) => el.isConnected && el.getBoundingClientRect().width > 0 &&
      el.getBoundingClientRect().height < 4).map(name);
  return { overflowX: de.scrollWidth - vw, clipped, collapsed };
})()`;

/** The geometry of a refusal row, read beside the row that carries it. */
export const REFUSAL_MEASURE = `(() => {
  const shown = (el) => !!el && el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
  const box = (el) => {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { height: Math.round(r.height), width: Math.round(r.width), top: Math.round(r.top), visible: shown(el) };
  };
  const retry = document.querySelector('#forecast-retry');
  const retryBox = retry?.getBoundingClientRect();
  const retryPoint = retryBox ? {x:retryBox.x + retryBox.width / 2, y:retryBox.y + retryBox.height / 2} : null;
  const panel = document.querySelector('#forecast-player');
  const reason = retry?.previousElementSibling?.textContent?.trim() || null;
  return {
    panel: box(panel),
    retry: box(retry),
    retryReachable: !!retryPoint && retry.contains(document.elementFromPoint(retryPoint.x, retryPoint.y)),
    retryPoint,
    reason,
    reasonVisible: !!reason && shown(retry?.previousElementSibling || null),
  };
})()`;

/** Whether a scripted scroll makes monotonic progress (SP-14). */
export const SCROLL_READ = `(() => ({ top: Math.round(document.documentElement.scrollTop),
  height: document.documentElement.scrollHeight, inner: innerHeight }))()`;

/**
 * SP-17 — every request a run makes, split by origin. Aborted requests are the
 * audit's own navigations, not the product's failures. Shared by the audit and
 * the mutation check so the falsifier records what the audit records.
 */
export function attachHttpRecorder(session, origin) {
  const errors = { sameOrigin: [], thirdParty: [], suppress: false };
  const requested = new Map();
  const record = (url, entry) => {
    // The audit's own forced refusal is not a product failure, so the caller
    // can close the recorder while it is deliberately failing a request.
    if (errors.suppress === true || (typeof errors.suppress === 'string' && errors.suppress === url)) return;
    if (!url || !url.startsWith('http')) return;
    (new URL(url).origin === origin ? errors.sameOrigin : errors.thirdParty).push(entry);
  };
  session.on('Network.requestWillBeSent', event => requested.set(event.requestId, event.request.url));
  session.on('Network.loadingFinished', event => requested.delete(event.requestId));
  session.on('Network.responseReceived', event => {
    if (event.response.status < 400) return;
    record(event.response.url, {url: event.response.url, status: event.response.status});
  });
  session.on('Network.loadingFailed', event => {
    const url = requested.get(event.requestId);
    requested.delete(event.requestId);
    if (event.canceled || event.errorText === 'net::ERR_ABORTED') return;
    record(url, {url, error: event.errorText});
  });
  return errors;
}
