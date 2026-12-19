import { h, setStatus } from './ui.js';
import { isPreferred, setPreferred } from './prefs.js';

const $ = (id) => document.getElementById(id);

/** A Prefer / Preferred toggle button; announces the result in #pref-note. */
export function toggleButton(id, name, onChange) {
  const b = h('button', { type: 'button', class: 'button button-quiet pref-toggle', 'aria-pressed': String(isPreferred(id)) }, isPreferred(id) ? 'Preferred' : 'Prefer');
  b.setAttribute('aria-label', `${isPreferred(id) ? 'Remove' : 'Set'} ${name} as a preferred retailer`);
  b.addEventListener('click', () => {
    const r = setPreferred(id, !isPreferred(id));
    if (!r.ok) { setStatus($('pref-note'), r.reason, 'error'); return; }
    setStatus($('pref-note'), `${name} ${isPreferred(id) ? 'is now' : 'is no longer'} a preferred retailer. Saved only on this device.`, 'ok');
    onChange();
  });
  return b;
}
