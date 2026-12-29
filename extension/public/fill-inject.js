/**
 * F-014 "Avto-doldurma" — runs INSIDE the page (Runtime.evaluate, like DevTools console input).
 * window.__apiLensFill:
 *   pick(texts)  → Promise<field[]>  hover highlights, click adds, Esc / Enter / finish() ends
 *   finish()                         ends pick()
 *   capture()    → field[]           every filled, editable field
 *   fill(fields) → Promise<result[]> fills in list order
 *   locate(field)→ boolean           scrolls to the field and flashes it
 *   record()                         ⏺ sends every thing the user does to __apiLensFillEmit (D11)
 *   stopRecord() → field[]           ⏹ ends it; returns what was not sent yet
 * It clicks a button only when the user added it to the set as a step (kind 'click', e.g. «Növbəti»).
 */
(() => {
  const VERSION = 7;
  if (window.__apiLensFill && window.__apiLensFill.version === VERSION) return;
  if (window.__apiLensFill) window.__apiLensFill.finish();
  const here = () => location.pathname + location.search + location.hash;

  /** Dropdown roots of common UI libraries, most specific first. */
  const COMBO_ROOTS = [
    // Ant Design — any prefix (ConfigProvider prefixCls: .ant-select, .vis-select …)
    '.ant-select',
    '[class*="-select-single"]',
    '[class*="-select-multiple"]',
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
    '[class*="-select-item-option"]',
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
  const DATE_ROOTS = '.ant-picker, [class*="-picker-input"], .p-calendar, .react-datepicker__input-container, .MuiPickersInputBase-root, .el-date-editor';
  /** Open parts of dropdowns / calendars: a click there is a part of the field, not a step. */
  const POPUP_SEL =
    '[class*="-select-dropdown"], [class*="-picker-dropdown"], .p-dropdown-panel, .p-multiselect-panel, .p-datepicker, .select2-dropdown, .MuiPickersPopper-root, .MuiDateCalendar-root, .react-datepicker, .react-datepicker-popper, .el-picker-panel, .el-select-dropdown, .flatpickr-calendar, [role="listbox"]';
  /** A dropdown that holds fields of its own (D14): click «Ünvan» → Bina, Blok, Mənzil … */
  const PANEL_SEL = '.ant-dropdown, [class*="-dropdown-placement-"]';
  const TRIGGER_SEL = '[class*="-dropdown-trigger"]';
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

  const BUTTON_SEL =
    'button, [role="button"], input[type="submit"], input[type="button"], a[href], [role="tab"], [role="menuitem"]';
  function buttonOf(target) {
    if (!(target instanceof Element)) return null;
    return safeClosest(target, BUTTON_SEL);
  }
  const isButton = (el) => safeMatches(el, BUTTON_SEL);
  function buttonText(b) {
    const own = cleanLabel(b.innerText || b.value || b.getAttribute('aria-label') || b.title || '');
    if (own) return own;
    const icon = b.querySelector('[aria-label], [title], img[alt]'); // icon-only button
    return icon ? cleanLabel(icon.getAttribute('aria-label') || icon.getAttribute('title') || icon.getAttribute('alt')) : '';
  }
  const isPointer = (el) => getComputedStyle(el).cursor === 'pointer';
  /** A clickable thing that is not a button (card, table row, <div onClick>): the outermost "hand cursor" element. */
  function pointerOf(target) {
    let el = target;
    if (!(el instanceof Element) || !isPointer(el)) return null;
    while (el.parentElement && el.parentElement !== document.body && isPointer(el.parentElement)) el = el.parentElement;
    return el === document.body || el === document.documentElement ? null : el;
  }
  function describeClick(b) {
    const label = buttonText(b);
    const tag = isButton(b) ? undefined : b.tagName.toLowerCase();
    const list = clickables(tag, label);
    return { label, nth: Math.max(0, list.indexOf(b)), css: cssPath(b), kind: 'click', value: '', ...(tag ? { tag } : {}) };
  }
  function clickables(tag, label) {
    if (!tag) return allButtons().filter((b) => buttonText(b) === label);
    return [...document.getElementsByTagName(tag)].filter((b) => buttonText(b) === label && visible(b) && (isPointer(b) || safeMatches(b, OPTION_SEL)));
  }
  const allButtons = () => [...document.querySelectorAll(BUTTON_SEL)].filter((b) => visible(b) && !comboRoot(b));

  // ---- fields inside a dropdown panel (D14): hidden, or not on the page at all, until it is opened
  /** The panel a field is in — or null (lists of options and calendars are not such panels). */
  function panelOf(el) {
    const p = safeClosest(el, PANEL_SEL);
    return p && !safeClosest(p, POPUP_SEL) && triggerOf(p) ? p : null;
  }
  /** What opens the panel: next to it on the page, else (panel put into <body>) the open one. */
  function triggerOf(panel) {
    let n = panel.parentElement;
    for (let i = 0; i < 4 && n && n !== document.body; i++, n = n.parentElement) {
      const own = [...n.querySelectorAll(TRIGGER_SEL)].filter((t) => !panel.contains(t));
      if (own.length) return own.length === 1 ? own[0] : null;
    }
    if (!visible(panel)) return null;
    return [...document.querySelectorAll('[class*="-dropdown-open"]')].filter((t) => !panel.contains(t)).at(-1) || null;
  }
  const panelFor = (trigger) =>
    [...document.querySelectorAll(PANEL_SEL)].find((p) => !safeClosest(p, POPUP_SEL) && triggerOf(p) === trigger) || null;
  const triggerInput = (t) => (safeMatches(t, 'input, textarea') ? t : t.querySelector('input, textarea'));
  function triggerLabel(t) {
    const input = triggerInput(t);
    return input ? labelOf(input) : buttonText(t);
  }
  const triggers = () => [...document.querySelectorAll(TRIGGER_SEL)].filter(visible);
  function describeTrigger(t) {
    const label = triggerLabel(t);
    return { label, nth: Math.max(0, triggers().filter((x) => triggerLabel(x) === label).indexOf(t)), css: cssPath(t) };
  }
  function findTrigger(o) {
    const same = o.label ? triggers().filter((t) => triggerLabel(t) === o.label) : [];
    if (same[o.nth ?? 0]) return same[o.nth ?? 0];
    try {
      const t = o.css && document.querySelector(o.css);
      return t && safeMatches(t, TRIGGER_SEL) && visible(t) && (!o.label || !triggerLabel(t) || triggerLabel(t) === o.label) ? t : null;
    } catch {
      return null;
    }
  }
  /** By the trigger's state: a closing panel stays visible until its animation ends. */
  const isOpen = (t) => safeMatches(t, '[class*="-dropdown-open"]');
  async function openPanel(trigger) {
    const shown = () => {
      const p = panelFor(trigger);
      return p && visible(p) && isOpen(trigger) ? p : null;
    };
    if (!shown()) clickLike(triggerInput(trigger) || trigger);
    for (let i = 0; i < 25 && !shown(); i++) await sleep(60);
    return shown();
  }
  async function closePanel(trigger) {
    if (!isOpen(trigger)) return;
    // not a click outside first: some lists are then closed only by name and stay on the screen
    clickLike(triggerInput(trigger) || trigger);
    for (let i = 0; i < 10 && isOpen(trigger); i++) await sleep(60);
    if (isOpen(trigger)) clickLike(document.body);
  }

  /** Fields of the page; with `panel` — the fields of that panel, also while it is closed. */
  function allControls(panel) {
    const out = [];
    const seen = new Set();
    let els;
    try {
      els = (panel || document).querySelectorAll(`input, textarea, select, [contenteditable="true"], ${COMBO_SEL}`);
    } catch {
      els = (panel || document).querySelectorAll('input, textarea, select, [contenteditable="true"]');
    }
    for (const el of els) {
      const c = controlOf(el);
      if (!c || seen.has(c)) continue;
      seen.add(c);
      if (panel || (visible(c) && !panelOf(c))) out.push(c);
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
      '.ant-select-selection-item, [class*="-select-selection-item"], .MuiSelect-select, .p-dropdown-label, .react-select__single-value, .el-select__selected-item, .ng-value-label, .select2-selection__rendered, .vs__selected',
    );
    if (pick && !pick.matches('.p-placeholder, [class*="-select-selection-placeholder"]')) {
      return norm(pick.getAttribute('title') || pick.innerText);
    }
    const input = c.matches('input') ? c : c.querySelector('input:not([type="hidden"])');
    if (input && input.value) return norm(input.value);
    if (c.querySelector('[class*="-select-selection-placeholder"], .p-placeholder')) return '';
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
    if (isButton(c)) return describeClick(c);
    const kind = kindOf(c);
    const label = labelOf(c);
    const panel = panelOf(c);
    const list = panel ? allControls(panel) : controls || allControls();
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
      ...(panel ? { open: describeTrigger(triggerOf(panel)) } : {}),
    };
  }

  /** The field on the page now: by label (+ position), then name, id, placeholder, CSS path. */
  function find(f) {
    if (f.kind === 'click') {
      const same = clickables(f.tag, f.label);
      if (same[f.nth ?? 0]) return same[f.nth ?? 0];
      try {
        const el = f.css && document.querySelector(f.css);
        return el && (f.tag ? el.tagName.toLowerCase() === f.tag : isButton(el)) && visible(el) ? el : null;
      } catch {
        return null;
      }
    }
    let panel = null;
    if (f.open) {
      const t = findTrigger(f.open);
      panel = t && panelFor(t);
      if (!panel) return null; // not opened yet
    }
    const controls = allControls(panel);
    if (f.label) {
      const same = controls.filter((c) => labelOf(c) === f.label);
      if (same[f.nth ?? 0]) return same[f.nth ?? 0];
    }
    // fallbacks must not land on another field (a form step may reuse the same place)
    const fits = (c) => (!panel || panel.contains(c)) && (!f.label || !labelOf(c) || labelOf(c) === f.label);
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

  const optionText = (o) => norm(o.getAttribute('title') || o.innerText);
  function visibleOptions() {
    return [...document.querySelectorAll(OPTION_SEL)].filter((o) => {
      if (!visible(o) || o.closest('[aria-hidden="true"]')) return false;
      const r = o.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return false;
      return !o.parentElement || !safeClosest(o.parentElement, OPTION_SEL); // not the inner part of an option
    });
  }

  // ---- the page's own API calls: dropdown lists filled from an API (fetch / XHR)
  /** Requests started less than this ago count as open (a long poll must not block forever). */
  const NET_STALE_MS = 15000;
  function net() {
    if (window.__apiLensNet) return window.__apiLensNet;
    const open = new Map();
    let n = 0;
    const state = { open, last: Date.now() };
    const begin = () => {
      const id = ++n;
      open.set(id, Date.now());
      state.last = Date.now();
      return () => {
        open.delete(id);
        state.last = Date.now();
      };
    };
    const origFetch = window.fetch;
    if (typeof origFetch === 'function') {
      window.fetch = function (...args) {
        const end = begin();
        try {
          return origFetch.apply(window, args).finally(end);
        } catch (e) {
          end();
          throw e;
        }
      };
    }
    const origSend = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.send = function (...args) {
      const end = begin();
      this.addEventListener('loadend', end, { once: true });
      try {
        return origSend.apply(this, args);
      } catch (e) {
        end();
        throw e;
      }
    };
    window.__apiLensNet = state;
    return state;
  }
  function busy() {
    const st = net();
    const now = Date.now();
    for (const [id, t0] of st.open) if (now - t0 > NET_STALE_MS) st.open.delete(id);
    return st.open.size > 0;
  }
  const quietFor = () => Date.now() - net().last;
  /** Waits until no API call has been open for `quietMs` — at most `maxMs`. */
  async function idle(maxMs, quietMs = 250) {
    const end = Date.now() + maxMs;
    while (Date.now() < end && (busy() || quietFor() < quietMs)) await sleep(60);
  }
  /** A spinner / "loading" row in an open list. */
  const LOADING_SEL = '[class*="-select-dropdown"] [class*="-spin"], [aria-busy="true"], .MuiAutocomplete-loading, .p-dropdown-loader, .react-select__loading-indicator';
  const listLoading = () => [...document.querySelectorAll(LOADING_SEL)].some(visible);

  /**
   * The option to click: waits while the list is loading (API call open, spinner) — up to `ms`;
   * gives up earlier only when nothing has been loading for a while and still no match.
   */
  async function waitOption(value, ms, minMs = 1200) {
    const start = Date.now();
    for (;;) {
      const o = bestMatch(visibleOptions(), optionText, value);
      if (o) return o;
      const waited = Date.now() - start;
      if (waited > ms) return null;
      if (waited > minMs && !busy() && quietFor() > 700 && !listLoading()) return null;
      await sleep(80);
    }
  }
  /** What the list showed — told to the user when the value was not in it. */
  const seenOptions = () => [...new Set(visibleOptions().map(optionText).filter(Boolean))].slice(0, 8);

  function closeCombo(c) {
    const input = c.querySelector('input') || c;
    press(input, 'Escape');
    input.blur?.();
  }

  /** The text box a list is searched with: in the field itself or in its open part. */
  function searchInput(c) {
    const sel = 'input:not([type="hidden"]):not([type="checkbox"]):not([readonly])';
    if (safeMatches(c, sel)) return c;
    return c.querySelector(sel) || [...document.querySelectorAll(POPUP_SEL)].filter(visible).map((p) => p.querySelector(sel)).find(Boolean);
  }

  /**
   * D12: a list searched on the server — types what the user typed, waits for the answer, then
   * chooses `value`. No `value`, or a single result found by that very text → the first result.
   */
  async function searchOption(c, value, text) {
    const input = searchInput(c);
    if (!input) return null;
    setNative(input, text);
    await sleep(350); // the app's search debounce
    if (value !== '') {
      const found = await waitOption(value, 15000, 2500);
      if (found) return found;
    } else {
      await sleep(1000); // a longer debounce
      await idle(15000, 500);
    }
    const list = visibleOptions().filter((o) => o.getAttribute('aria-disabled') !== 'true');
    if (value === '') return list[0] || null;
    return list.length === 1 && lower(optionText(list[0])).includes(lower(text)) ? list[0] : null;
  }

  async function fillCombo(c, value, typed) {
    if (value === '' && !typed) return { status: 'ok' };
    if (value !== '' && lower(comboValue(c)) === lower(value)) return { status: 'ok' };
    const opener =
      c.querySelector('[class*="-select-selector"], .MuiSelect-select, .p-dropdown-trigger, .react-select__value-container, .el-select__wrapper, .el-input__wrapper, .ng-select-container, .select2-selection, .vs__dropdown-toggle') ||
      c.querySelector('[role="combobox"], input:not([type="hidden"])') ||
      c;
    // the previous field may have started loading this list (dependent dropdowns)
    await idle(6000);
    clickLike(opener);
    c.querySelector('input:not([type="hidden"])')?.focus();
    let option;
    if (typed) option = await searchOption(c, value, typed);
    else {
      option = await waitOption(value, 10000);
      // searchable list — long / virtual lists show only matches
      if (!option) option = await searchOption(c, value, value);
    }
    if (!option) {
      const seen = seenOptions();
      closeCombo(c);
      return { status: 'no_option', seen };
    }
    option.scrollIntoView({ block: 'nearest' });
    clickLike(option);
    await sleep(60);
    if (visibleOptions().length && lower(comboValue(c)) !== lower(value)) closeCombo(c);
    await idle(6000); // what this choice loads (the next dropdown's list)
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

  /** D14: the field of a panel, with the panel open; its trigger when that one is still locked. */
  async function reachInPanel(f, ms) {
    const end = Date.now() + ms;
    for (;;) {
      const t = findTrigger(f.open);
      const locked = !!t && disabledOf(t);
      if (t && !locked && (await openPanel(t))) {
        const c = find(f);
        if (c) return c;
      }
      if (Date.now() > end) return locked ? t : null;
      await sleep(150);
    }
  }

  async function fillOne(f, waitMs = 0) {
    if (f.secret && !f.value) return { status: 'no_secret' }; // ⏺ does not write passwords down
    // recorded (D11): what earlier fields bring up / unlock is waited for
    let c = f.open
      ? await reachInPanel(f, f.url ? Math.max(waitMs, 5500) : waitMs)
      : await findWait(f, f.url ? Math.max(waitMs, 2500) : waitMs);
    if (!c) return { status: 'missing' };
    for (let i = 0; f.url && !f.open && i < 20 && c.isConnected && disabledOf(c); i++) {
      await sleep(150);
      c = find(f) || c;
    }
    if (f.kind === 'click') {
      if (c.disabled || c.getAttribute('aria-disabled') === 'true') return { status: 'disabled' };
      c.scrollIntoView({ block: 'center' });
      const r = c.getBoundingClientRect();
      const opts = { bubbles: true, cancelable: true, view: window, button: 0, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
      const before = here();
      c.dispatchEvent(new MouseEvent('mousedown', opts));
      c.dispatchEvent(new MouseEvent('mouseup', opts));
      if (c.click) c.click();
      else c.dispatchEvent(new MouseEvent('click', opts));
      if (f.nav) {
        // the next step has its own URL: wait for it (first the API call of this step)
        const end = Date.now() + 20000;
        let still = Date.now();
        while (here() === before) {
          if (busy()) still = Date.now();
          if (Date.now() > end || Date.now() - still > 5000) return { status: 'no_nav' };
          await sleep(80);
        }
      }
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
        return fillCombo(c, value, f.search);
      case 'date': {
        const iso = c.type === 'date';
        setNative(c, iso ? toIsoDate(value) : value);
        if (!iso) press(c, 'Enter');
        c.blur();
        return { status: 'ok' };
      }
      default:
        setNative(c, value);
        if (!f.keep) c.blur?.(); // keep: the next step clicks a suggestion that closes on blur
        return { status: 'ok' };
    }
  }

  /** `afterStep`: the list starts right after a click step — its fields may still be appearing. */
  async function fill(fields, afterStep = false) {
    net(); // count the page's API calls from now on
    const out = [];
    let wait = afterStep;
    /** The panel being filled — closed before a field outside it. */
    let opened = null;
    const leavePanel = async () => {
      const t = opened && findTrigger(opened);
      opened = null;
      if (t) await closePanel(t);
    };
    for (const f of fields) {
      try {
        if (opened && f.kind !== 'click' && (f.open?.label !== opened.label || f.open?.nth !== opened.nth)) await leavePanel();
        if (f.open) opened = f.open;
        out.push(await fillOne(f, wait ? (f.url ? 8000 : 4000) : 0));
        wait = f.kind === 'click' || !!f.keep;
      } catch (e) {
        out.push({ status: 'error', detail: String((e && e.message) || e) });
      }
      // what this field started loading (dependent fields) — short when nothing is loading
      await idle(f.kind === 'combo' || f.kind === 'select' ? 6000 : 3000, 150);
    }
    // a panel with its own button («Təsdiq») stays open: the next step may press it
    const t = opened && findTrigger(opened);
    const p = t && panelFor(t);
    if (p && ![...p.querySelectorAll(BUTTON_SEL)].some(visible)) await leavePanel();
    return out;
  }

  /** The fields of a trigger's panel; a panel never opened is opened for a moment to read it. */
  async function panelControls(trigger, open) {
    let p = panelFor(trigger);
    if (p) return allControls(p);
    if (!open || disabledOf(trigger)) return [];
    p = await openPanel(trigger);
    return p ? allControls(p) : [];
  }

  async function capture() {
    const controls = allControls();
    /** [field, where it stands on the page] — fields of a panel stand where its trigger is. */
    const placed = controls.map((c) => [c, c]);
    const toClose = [];
    for (const t of triggers()) {
      const input = triggerInput(t);
      const shut = !panelFor(t);
      // only one that shows a value: a menu button must not be pressed
      const inner = await panelControls(t, !!input && input.readOnly && input.value !== '');
      if (shut && inner.length) toClose.push(t);
      for (const c of inner) placed.push([c, t]);
    }
    placed.sort(([, a], [, b]) => (a === b ? 0 : a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
    const fields = placed
      .map(([c]) => c)
      .filter((c) => {
        const kind = kindOf(c);
        if (disabledOf(c)) return false;
        if (kind === 'text' && (c.readOnly || c.getAttribute('aria-readonly') === 'true')) return false;
        const v = valueOf(c, kind);
        return kind === 'checkbox' || kind === 'radio' ? v === 'true' : v !== '';
      })
      .map((c) => describe(c, controls));
    for (const t of toClose) await closePanel(t);
    return fields;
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
        if (!e.isTrusted) return; // our own click that opens a panel (D14)
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
      };
      const onClick = (e) => {
        if (!e.isTrusted) return;
        block(e);
        const c = controlOf(e.target) || buttonOf(e.target);
        if (!c) return;
        const trigger = safeClosest(c, TRIGGER_SEL);
        if (trigger && c.readOnly && !disabledOf(trigger)) {
          // «Ünvan» itself cannot be typed into — open it, the fields inside are picked
          void openPanel(trigger);
          return;
        }
        const f = describe(c);
        const same = picked.findIndex((p) => p.css === f.css && p.label === f.label && p.open?.css === f.open?.css);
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

  // ---------------------------------------------------------------- ⏺ recording (D11)

  const MULTI_SEL = '[class*="-select-multiple"], .p-multiselect, .react-select__value-container--is-multi, select[multiple]';

  let recorder = null;

  function record() {
    if (recorder) return;
    /** The field being worked on: described when entered (its label may change once filled). */
    let active = null;
    let queue = null; // set by stopRecord: collect instead of send
    const emit = (f) => {
      if (queue) queue.push(f);
      else if (typeof window.__apiLensFillEmit === 'function') window.__apiLensFillEmit(JSON.stringify(f));
    };
    const emitField = (a, value, extra) => emit({ ...a.desc, value: a.desc.secret ? '' : value, ...extra });

    function enter(c, force) {
      if (active && active.c === c) return;
      check();
      const kind = kindOf(c);
      active = { c, kind, desc: { ...describe(c), url: here() }, last: force ? null : valueOf(c, kind), resync: false, typed: false };
    }
    /** Sends the value of the active field if it has changed. */
    function check() {
      const a = active;
      if (!a || !a.c.isConnected) return;
      // «Ünvan» only shows what was typed in its panel — those fields are written down (D14)
      if (a.c.readOnly && safeClosest(a.c, TRIGGER_SEL)) return;
      const now = valueOf(a.c, a.kind);
      if (a.resync) {
        a.resync = false;
        a.last = now;
        return;
      }
      if (now === a.last) return;
      a.last = now;
      emitField(a, now, a.picked ? { search: a.picked } : undefined);
      a.picked = undefined;
    }
    const later = (ms) => setTimeout(() => recorder && check(), ms);

    const inPopup = (t) => t instanceof Element && !!safeClosest(t, POPUP_SEL);

    const onFocus = (e) => {
      if (inPopup(e.target)) return;
      const c = controlOf(e.target);
      if (c) enter(c);
    };
    const onBlur = () => {
      // text: right now (the page may be leaving); lists and calendars write their value a bit later
      if (active && active.kind === 'text') check();
      else later(200);
    };
    let typing;
    /** What the user typed into the list's search box (D12) — '' when nothing. */
    const searchText = () => (active.typed ? String(searchInput(active.c)?.value ?? '').trim() : '');
    const onInput = (e) => {
      if (!e.isTrusted) return;
      if (active && active.kind === 'combo' && (inPopup(e.target) || active.c.contains(e.target))) active.typed = true;
      if (inPopup(e.target)) return;
      const c = controlOf(e.target);
      if (!c) return;
      const kind = kindOf(c);
      if (kind === 'combo' || kind === 'checkbox' || kind === 'radio' || kind === 'select') return; // search text / onChange
      if (!active || active.c !== c) enter(c, true);
      clearTimeout(typing);
      typing = later(400);
    };
    const onChange = (e) => {
      if (!e.isTrusted || inPopup(e.target)) return;
      const c = controlOf(e.target);
      if (!c) return;
      const kind = kindOf(c);
      if (kind !== 'checkbox' && kind !== 'radio' && kind !== 'select') return;
      check();
      active = null;
      emit({ ...describe(c), url: here() });
    };
    const onKey = (e) => {
      if (!e.isTrusted || !active) return;
      if (e.key === 'Enter' && active.kind === 'text') check(); // may submit the form
      else if (e.key === 'Enter' || e.key === 'Tab') {
        // choice made with the keyboard
        if (active.kind === 'combo' && e.key === 'Enter') {
          active.picked = searchText() || undefined;
          active.typed = false;
        }
        later(200);
      }
    };
    const onClick = (e) => {
      if (!e.isTrusted || !(e.target instanceof Element)) return;
      const t = e.target;
      const option = safeClosest(t, OPTION_SEL);
      if (option && option.getAttribute('role') !== 'menuitem' && active && active.kind === 'combo') {
        if (option.getAttribute('aria-disabled') === 'true') return;
        const multi = safeMatches(active.c, MULTI_SEL) || !!active.c.querySelector(MULTI_SEL);
        const search = searchText();
        emitField(active, optionText(option), { ...(multi ? { multi: true } : {}), ...(search ? { search } : {}) });
        active.typed = false;
        active.resync = true; // the field may show the choice with other words
        return void later(250);
      }
      // suggestions under a plain text field (role=option …) → a step of its own
      const suggestion = option && active && active.kind === 'text' ? option : null;
      if (!suggestion && inPopup(t)) return void later(200);
      const c = controlOf(t);
      if (c && !isButton(c)) return void (kindOf(c) === 'date' && later(200));
      const own = suggestion || buttonOf(t);
      // a <label>: its checkbox / file field reports itself
      if (!own && t.closest('label')?.control) return;
      const b = own || pointerOf(t);
      if (!b) return;
      check(); // the value typed just before goes first
      active = null;
      emit({ ...describeClick(b), url: here() });
    };
    const onHide = () => check();

    const events = [
      ['focusin', onFocus],
      ['focusout', onBlur],
      ['input', onInput],
      ['change', onChange],
      ['keydown', onKey],
      ['click', onClick],
      ['pagehide', onHide],
    ];
    for (const [type, fn] of events) window.addEventListener(type, fn, true);
    const now = document.activeElement && controlOf(document.activeElement);
    if (now) enter(now);

    recorder = {
      end() {
        queue = [];
        check();
        for (const [type, fn] of events) window.removeEventListener(type, fn, true);
        clearTimeout(typing);
        recorder = null;
        return queue;
      },
    };
  }

  window.__apiLensFill = {
    record,
    stopRecord: () => (recorder ? recorder.end() : []),
    version: VERSION,
    pick,
    finish: () => picking && picking.end(),
    capture,
    fill,
    locate,
  };
})();
