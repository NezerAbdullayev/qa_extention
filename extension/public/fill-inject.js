/**
 * F-014 "Doldur" — runs INSIDE the page (Runtime.evaluate, like DevTools console input).
 * window.__apiLensFill:
 *   pick(texts)  → Promise<field[]>  hover highlights, click adds, Esc / Enter / finish() ends
 *   finish()                         ends pick()
 *   capture()    → field[]           every filled, editable field
 *   fill(fields) → Promise<result[]> fills in list order
 *   locate(field)→ boolean           scrolls to the field and flashes it
 * It clicks a button only when the user added it to the set as a step (kind 'click', e.g. «Növbəti»).
 */
(() => {
  const VERSION = 3;
  if (window.__apiLensFill && window.__apiLensFill.version === VERSION) return;
  if (window.__apiLensFill) window.__apiLensFill.finish();

  /** Dropdown roots of common UI libraries, most specific first. */
  const COMBO_ROOTS = [
    '.ant-select',
    '.MuiAutocomplete-root',
    '.MuiSelect-root',
    '.MuiInputBase-root:has(.MuiSelect-select)',
    '.p-dropdown',
    '.p-multiselect',
    '.p-autocomplete',
    '.react-select__control',
    '.el-select',
    '.ng-select',
    '.v-select',
    '.select2-container',
    '.choices',
    '[aria-haspopup="listbox"]',
    '[role="combobox"]',
  ];
  const COMBO_SEL = COMBO_ROOTS.join(',');
  const OPTION_SEL = [
    '[role="option"]',
    '.ant-select-item-option',
    '.MuiAutocomplete-option',
    '.MuiMenuItem-root',
    '.p-dropdown-item',
    '.p-multiselect-item',
    '.p-autocomplete-item',
    '.react-select__option',
    '.el-select-dropdown__item',
    '.ng-option',
    '.select2-results__option',
    '.choices__item--choice',
    '[role="menuitem"]',
  ].join(',');
  const DATE_ROOTS = '.ant-picker, .p-calendar, .react-datepicker__input-container, .MuiPickersInputBase-root, .el-date-editor';
  const SKIP_TYPES = new Set(['hidden', 'submit', 'button', 'reset', 'image', 'file']);

  const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const cleanLabel = (s) => norm(s).replace(/[\s:*]+$/, '').slice(0, 80);

  function safeMatches(el, sel) {
    try {
      return el.matches(sel);
    } catch {
      return false;
    }
  }
  function safeClosest(el, sel) {
    try {
      return el.closest(sel);
    } catch {
      return null;
    }
  }

  function comboRoot(el) {
    for (const sel of COMBO_ROOTS) {
      const r = safeClosest(el, sel);
      if (!r) continue;
      // a plain text input with role=combobox but no list is still a text field
      if (sel === '[role="combobox"]' && r.tagName === 'INPUT' && !r.getAttribute('aria-controls') && !r.getAttribute('aria-owns') && !r.readOnly) continue;
      return r;
    }
    return null;
  }

  function visible(el) {
    if (!el.getClientRects().length) return false;
    const st = getComputedStyle(el);
    return st.visibility !== 'hidden' && st.display !== 'none';
  }

  /** Field (control) for an element the user pointed at — or null. */
  function controlOf(target) {
    if (!(target instanceof Element)) return null;
    const combo = comboRoot(target);
    if (combo) return combo;
    let el = safeClosest(target, 'input, textarea, select, [contenteditable="true"]');
    if (!el && target.tagName === 'LABEL') {
      el = target.control || target.querySelector('input, textarea, select');
    }
    if (!el) return null;
    if (el.tagName === 'INPUT' && SKIP_TYPES.has((el.type || '').toLowerCase())) return null;
    return comboRoot(el) || el;
  }

  const BUTTON_SEL = 'button, [role="button"], input[type="submit"], input[type="button"], a[href]';
  function buttonOf(target) {
    if (!(target instanceof Element)) return null;
    return safeClosest(target, BUTTON_SEL);
  }
  const isButton = (el) => safeMatches(el, BUTTON_SEL);
  const buttonText = (b) => cleanLabel(b.innerText || b.value || b.getAttribute('aria-label') || b.title || '');
  const allButtons = () => [...document.querySelectorAll(BUTTON_SEL)].filter((b) => visible(b) && !comboRoot(b));

  function allControls() {
    const out = [];
    const seen = new Set();
    let els;
    try {
      els = document.querySelectorAll(`input, textarea, select, [contenteditable="true"], ${COMBO_SEL}`);
    } catch {
      els = document.querySelectorAll('input, textarea, select, [contenteditable="true"]');
    }
    for (const el of els) {
      const c = controlOf(el);
      if (!c || seen.has(c)) continue;
      seen.add(c);
      if (visible(c)) out.push(c);
    }
    return out;
  }

  function kindOf(c) {
    if (c.tagName === 'SELECT') return 'select';
    if (c.tagName === 'INPUT') {
      const type = (c.type || 'text').toLowerCase();
      if (type === 'checkbox' || type === 'radio') return type;
      if (type === 'date' || type === 'datetime-local' || safeClosest(c, DATE_ROOTS)) return 'date';
      return 'text';
    }
    if (c.tagName === 'TEXTAREA' || c.isContentEditable) return 'text';
    return 'combo';
  }

  const isControlish = (n) =>
    safeMatches(n, 'input, textarea, select, button, [contenteditable="true"]') || safeMatches(n, COMBO_SEL);

  /** The last text before `el` inside `anc`, skipping other fields (their texts are their values). */
  function textBefore(anc, el) {
    let last = null;
    let done = false;
    const visit = (n) => {
      if (done) return;
      if (n === el) {
        done = true;
        return;
      }
      if (n.nodeType === 3) {
        const t = norm(n.nodeValue);
        if (t && t !== '*' && t !== ':') last = t;
        return;
      }
      if (n.nodeType !== 1) return;
      if (!n.contains(el)) {
        if (isControlish(n)) {
          last = null;
          return;
        }
        if (/^(SCRIPT|STYLE|SVG|svg|TEMPLATE|NOSCRIPT)$/.test(n.tagName)) return;
      }
      for (const c of n.childNodes) visit(c);
    };
    visit(anc);
    return last;
  }

  function labelOf(c) {
    const input = c.matches('input, textarea, select') ? c : c.querySelector('input, textarea, select');
    const target = input || c;
    if (target.id) {
      const l = document.querySelector(`label[for="${CSS.escape(target.id)}"]`);
      if (l && norm(l.innerText)) return cleanLabel(l.innerText);
    }
    const wrap = target.closest('label');
    if (wrap) {
      const t = norm(wrap.innerText);
      if (t) return cleanLabel(t);
    }
    for (const x of [target, c]) {
      const al = x.getAttribute('aria-label');
      if (al && norm(al)) return cleanLabel(al);
      const by = x.getAttribute('aria-labelledby');
      if (by) {
        const t = by.split(/\s+/).map((id) => document.getElementById(id)?.innerText ?? '').join(' ');
        if (norm(t)) return cleanLabel(t);
      }
    }
    let node = c;
    for (let depth = 0; depth < 6 && node.parentElement && node !== document.body; depth++) {
      node = node.parentElement;
      const t = textBefore(node, c);
      if (t && t.length <= 80) return cleanLabel(t);
    }
    return cleanLabel(target.getAttribute('placeholder') || target.getAttribute('name') || '');
  }

  function comboValue(c) {
    const pick = c.querySelector(
      '.ant-select-selection-item, .MuiSelect-select, .p-dropdown-label, .react-select__single-value, .el-select__selected-item, .ng-value-label, .select2-selection__rendered, .vs__selected',
    );
    if (pick && !pick.matches('.p-placeholder, .ant-select-selection-placeholder')) {
      return norm(pick.getAttribute('title') || pick.innerText);
    }
    const input = c.matches('input') ? c : c.querySelector('input:not([type="hidden"])');
    if (input && input.value) return norm(input.value);
    if (c.querySelector('.ant-select-selection-placeholder, .p-placeholder')) return '';
    return '';
  }

  function valueOf(c, kind) {
    switch (kind) {
      case 'checkbox':
      case 'radio':
        return c.checked ? 'true' : 'false';
      case 'select':
        return norm(c.selectedOptions[0]?.text ?? '');
      case 'combo':
        return comboValue(c);
      default:
        return c.isContentEditable ? norm(c.innerText) : String(c.value ?? '');
    }
  }

  function disabledOf(c) {
    if (c.disabled || c.getAttribute('aria-disabled') === 'true') return true;
    if (/(^|[\s_-])disabled\b/i.test(c.className?.baseVal ?? c.className ?? '')) return true;
    const input = c.querySelector?.('input, select, textarea');
    return !!(input && input.disabled);
  }

  function cssPath(el) {
    const parts = [];
    for (let n = el; n && n.nodeType === 1 && n !== document.body; n = n.parentElement) {
      if (n.id && !/\d{3,}|:/.test(n.id)) {
        parts.unshift(`#${CSS.escape(n.id)}`);
        break;
      }
      let i = 1;
      for (let s = n.previousElementSibling; s; s = s.previousElementSibling) if (s.tagName === n.tagName) i++;
      parts.unshift(`${n.tagName.toLowerCase()}:nth-of-type(${i})`);
    }
    return parts.join(' > ');
  }

  function describe(c, controls) {
    if (isButton(c)) {
      const label = buttonText(c);
      const list = allButtons();
      const nth = list.slice(0, Math.max(0, list.indexOf(c))).filter((b) => buttonText(b) === label).length;
      return { label, nth, css: cssPath(c), kind: 'click', value: '' };
    }
    const kind = kindOf(c);
    const label = labelOf(c);
    const list = controls || allControls();
    const nth = list.filter((x) => x !== c && list.indexOf(x) < list.indexOf(c) && labelOf(x) === label).length;
    const input = c.matches('input, textarea, select') ? c : c.querySelector('input, textarea, select');
    return {
      label,
      nth,
      name: input?.getAttribute('name') || undefined,
      elId: input?.id || c.id || undefined,
      placeholder: input?.getAttribute('placeholder') || undefined,
      css: cssPath(c),
      kind,
      value: valueOf(c, kind),
      ...(input?.type === 'password' ? { secret: true } : {}),
    };
  }

  /** The field on the page now: by label (+ position), then name, id, placeholder, CSS path. */
  function find(f) {
    if (f.kind === 'click') {
      const same = allButtons().filter((b) => buttonText(b) === f.label);
      if (same[f.nth ?? 0]) return same[f.nth ?? 0];
      try {
        const el = f.css && document.querySelector(f.css);
        return el && isButton(el) && visible(el) ? el : null;
      } catch {
        return null;
      }
    }
    const controls = allControls();
    if (f.label) {
      const same = controls.filter((c) => labelOf(c) === f.label);
      if (same[f.nth ?? 0]) return same[f.nth ?? 0];
    }
    // fallbacks must not land on another field (a form step may reuse the same place)
    const fits = (c) => !f.label || !labelOf(c) || labelOf(c) === f.label;
    const byInput = (test) =>
      controls.find((c) => {
        const input = c.matches('input, textarea, select') ? c : c.querySelector('input, textarea, select');
        return input && test(input);
      });
    if (f.name) {
      const c = byInput((i) => i.getAttribute('name') === f.name);
      if (c && fits(c)) return c;
    }
    if (f.elId) {
      const el = document.getElementById(f.elId);
      const c = el && controlOf(el);
      if (c && fits(c)) return c;
    }
    if (f.placeholder) {
      const c = byInput((i) => i.getAttribute('placeholder') === f.placeholder);
      if (c && fits(c)) return c;
    }
    if (f.css) {
      try {
        const el = document.querySelector(f.css);
        const c = el && controlOf(el);
        if (c && fits(c)) return c;
      } catch {
        // invalid selector
      }
    }
    return null;
  }

  // ---------------------------------------------------------------- filling

  function setNative(el, value) {
    if (el.isContentEditable) {
      el.focus();
      el.textContent = value;
      el.dispatchEvent(new InputEvent('input', { bubbles: true }));
      return;
    }
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    el.focus();
    Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function press(el, key) {
    for (const type of ['keydown', 'keypress', 'keyup']) {
      el.dispatchEvent(new KeyboardEvent(type, { key, code: key, bubbles: true, cancelable: true }));
    }
  }

  function clickLike(el) {
    const r = el.getBoundingClientRect();
    const opts = { bubbles: true, cancelable: true, view: window, button: 0, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
    const P = window.PointerEvent || MouseEvent;
    el.dispatchEvent(new P('pointerdown', { ...opts, pointerId: 1, isPrimary: true }));
    el.dispatchEvent(new MouseEvent('mousedown', opts));
    el.dispatchEvent(new P('pointerup', { ...opts, pointerId: 1, isPrimary: true }));
    el.dispatchEvent(new MouseEvent('mouseup', opts));
    el.dispatchEvent(new MouseEvent('click', opts));
  }

  const lower = (s) => norm(s).toLocaleLowerCase();
  function bestMatch(items, textOf, value) {
    const v = lower(value);
    return (
      items.find((x) => lower(textOf(x)) === v) ||
      items.find((x) => lower(textOf(x)).startsWith(v)) ||
      items.find((x) => lower(textOf(x)).includes(v)) ||
      null
    );
  }

  const optionText = (o) => o.getAttribute('title') || o.innerText;
  function visibleOptions() {
    return [...document.querySelectorAll(OPTION_SEL)].filter((o) => visible(o) && !o.closest('[aria-hidden="true"]'));
  }
  async function waitOption(value, ms) {
    const end = Date.now() + ms;
    for (;;) {
      const o = bestMatch(visibleOptions(), optionText, value);
      if (o || Date.now() > end) return o;
      await sleep(80);
    }
  }

  function closeCombo(c) {
    const input = c.querySelector('input') || c;
    press(input, 'Escape');
    input.blur?.();
  }

  async function fillCombo(c, value) {
    if (value === '') return { status: 'ok' };
    if (lower(comboValue(c)) === lower(value)) return { status: 'ok' };
    const opener =
      c.querySelector('.ant-select-selector, .MuiSelect-select, .p-dropdown-trigger, .react-select__value-container, .el-select__wrapper, .el-input__wrapper, .ng-select-container, .select2-selection, .vs__dropdown-toggle') ||
      c.querySelector('[role="combobox"], input:not([type="hidden"])') ||
      c;
    clickLike(opener);
    c.querySelector('input:not([type="hidden"])')?.focus();
    let option = await waitOption(value, 1500);
    const search = c.querySelector('input:not([type="hidden"]):not([readonly])');
    if (!option && search) {
      setNative(search, value); // searchable list — long / virtual lists show only matches
      option = await waitOption(value, 1500);
    }
    if (!option) {
      closeCombo(c);
      return { status: 'no_option' };
    }
    option.scrollIntoView({ block: 'nearest' });
    clickLike(option);
    await sleep(60);
    if (visibleOptions().length && lower(comboValue(c)) !== lower(value)) closeCombo(c);
    return { status: 'ok' };
  }

  function toIsoDate(v) {
    const m = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/.exec(v.trim());
    return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : v;
  }

  /** Waits for the DOM to stay still for `quietMs` (a step's next screen rendered), at most `maxMs`. */
  async function settle(maxMs = 6000, quietMs = 400) {
    let last = Date.now();
    const mo = new MutationObserver(() => (last = Date.now()));
    mo.observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true });
    const start = Date.now();
    while (Date.now() - start < maxMs && Date.now() - last < quietMs) await sleep(80);
    mo.disconnect();
  }

  async function findWait(f, ms) {
    const end = Date.now() + ms;
    for (;;) {
      const c = find(f);
      if (c || Date.now() > end) return c;
      await sleep(150);
    }
  }

  async function fillOne(f, waitMs = 0) {
    const c = await findWait(f, waitMs);
    if (!c) return { status: 'missing' };
    if (f.kind === 'click') {
      if (c.disabled || c.getAttribute('aria-disabled') === 'true') return { status: 'disabled' };
      c.scrollIntoView({ block: 'center' });
      const r = c.getBoundingClientRect();
      const opts = { bubbles: true, cancelable: true, view: window, button: 0, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
      c.dispatchEvent(new MouseEvent('mousedown', opts));
      c.dispatchEvent(new MouseEvent('mouseup', opts));
      c.click();
      await settle();
      return { status: 'ok' };
    }
    if (disabledOf(c)) return { status: 'disabled' };
    const value = String(f.value ?? '');
    switch (f.kind) {
      case 'checkbox':
      case 'radio': {
        const want = value === 'true';
        if (c.checked !== want) c.click();
        return { status: 'ok' };
      }
      case 'select': {
        const opt = bestMatch([...c.options], (o) => o.text, value) || [...c.options].find((o) => o.value === value);
        if (!opt) return { status: 'no_option' };
        c.focus();
        Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(c, opt.value);
        c.dispatchEvent(new Event('input', { bubbles: true }));
        c.dispatchEvent(new Event('change', { bubbles: true }));
        return { status: 'ok' };
      }
      case 'combo':
        return fillCombo(c, value);
      case 'date': {
        const iso = c.type === 'date';
        setNative(c, iso ? toIsoDate(value) : value);
        if (!iso) press(c, 'Enter');
        c.blur();
        return { status: 'ok' };
      }
      default:
        setNative(c, value);
        c.blur?.();
        return { status: 'ok' };
    }
  }

  /** `afterStep`: the list starts right after a click step — its fields may still be appearing. */
  async function fill(fields, afterStep = false) {
    const out = [];
    let wait = afterStep;
    for (const f of fields) {
      try {
        out.push(await fillOne(f, wait ? 4000 : 0));
        wait = f.kind === 'click';
      } catch (e) {
        out.push({ status: 'error', detail: String((e && e.message) || e) });
      }
      await sleep(f.kind === 'combo' || f.kind === 'select' ? 250 : 40); // dependent fields load
    }
    return out;
  }

  function capture() {
    const controls = allControls();
    return controls
      .filter((c) => {
        const kind = kindOf(c);
        if (disabledOf(c)) return false;
        if (kind === 'text' && (c.readOnly || c.getAttribute('aria-readonly') === 'true')) return false;
        const v = valueOf(c, kind);
        return kind === 'checkbox' || kind === 'radio' ? v === 'true' : v !== '';
      })
      .map((c) => describe(c, controls));
  }

  // ---------------------------------------------------------------- page overlay

  const Z = '2147483647';
  function box(color) {
    const b = document.createElement('div');
    Object.assign(b.style, {
      position: 'fixed', pointerEvents: 'none', zIndex: Z, border: `2px solid ${color}`,
      background: `${color}22`, borderRadius: '3px', transition: 'all 60ms', display: 'none',
    });
    document.documentElement.appendChild(b);
    return b;
  }
  function place(b, el) {
    const r = el.getBoundingClientRect();
    Object.assign(b.style, { display: 'block', left: `${r.left - 2}px`, top: `${r.top - 2}px`, width: `${r.width + 4}px`, height: `${r.height + 4}px` });
  }

  function locate(f) {
    const c = find(f);
    if (!c) return false;
    c.scrollIntoView({ block: 'center', behavior: 'smooth' });
    const b = box('#f59e0b');
    setTimeout(() => place(b, c), 350);
    setTimeout(() => b.remove(), 1600);
    return true;
  }

  let picking = null;

  function pick(texts) {
    if (picking) picking.end();
    return new Promise((resolve) => {
      const picked = [];
      const marks = [];
      const hover = box('#2563eb');
      const tip = document.createElement('div');
      const bar = document.createElement('div');
      const common = { position: 'fixed', zIndex: Z, font: '12px/1.4 system-ui, sans-serif', pointerEvents: 'none' };
      Object.assign(tip.style, common, { background: '#1e3a8a', color: '#fff', padding: '2px 6px', borderRadius: '3px', display: 'none' });
      Object.assign(bar.style, common, { top: '8px', left: '50%', transform: 'translateX(-50%)', background: '#0f172a', color: '#fff', padding: '6px 12px', borderRadius: '6px', boxShadow: '0 2px 8px #0005' });
      document.documentElement.append(tip, bar);
      const showBar = () => (bar.textContent = `${texts.bar} (${picked.length})`);
      showBar();

      const onMove = (e) => {
        const c = controlOf(e.target) || buttonOf(e.target);
        if (!c) {
          hover.style.display = tip.style.display = 'none';
          return;
        }
        place(hover, c);
        const r = c.getBoundingClientRect();
        tip.textContent = isButton(c) ? `⏭ ${buttonText(c)}` : labelOf(c) || texts.noLabel;
        Object.assign(tip.style, { display: 'block', left: `${r.left}px`, top: `${Math.max(0, r.top - 22)}px` });
      };
      const block = (e) => {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
      };
      const onClick = (e) => {
        block(e);
        const c = controlOf(e.target) || buttonOf(e.target);
        if (!c) return;
        const f = describe(c);
        const same = picked.findIndex((p) => p.css === f.css && p.label === f.label);
        if (same >= 0) picked[same] = f;
        else {
          picked.push(f);
          const m = document.createElement('div');
          const r = c.getBoundingClientRect();
          Object.assign(m.style, {
            position: 'absolute', zIndex: Z, pointerEvents: 'none', left: `${r.left + scrollX - 10}px`, top: `${r.top + scrollY - 10}px`,
            background: '#2563eb', color: '#fff', font: 'bold 11px/18px system-ui', width: '18px', height: '18px', textAlign: 'center', borderRadius: '9px',
          });
          m.textContent = String(picked.length);
          document.documentElement.appendChild(m);
          marks.push(m);
        }
        showBar();
      };
      const onKey = (e) => {
        if (e.key === 'Escape' || e.key === 'Enter') {
          block(e);
          end();
        }
      };
      const down = ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'touchstart', 'dblclick', 'contextmenu'];
      window.addEventListener('mousemove', onMove, true);
      window.addEventListener('click', onClick, true);
      for (const t of down) window.addEventListener(t, block, true);
      window.addEventListener('keydown', onKey, true);

      function end() {
        window.removeEventListener('mousemove', onMove, true);
        window.removeEventListener('click', onClick, true);
        for (const t of down) window.removeEventListener(t, block, true);
        window.removeEventListener('keydown', onKey, true);
        for (const el of [hover, tip, bar, ...marks]) el.remove();
        picking = null;
        resolve(picked);
      }
      picking = { end };
    });
  }

  window.__apiLensFill = {
    version: VERSION,
    pick,
    finish: () => picking && picking.end(),
    capture,
    fill,
    locate,
  };
})();
