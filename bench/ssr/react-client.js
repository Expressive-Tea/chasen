import { createElement as h } from 'react';
import { hydrateRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { App, ref } from './react-app.js';
const s = performance.now();
window.ready = new Promise((resolve) => {
  hydrateRoot(document.getElementById('root'), h(App, { ...window.__DATA__, onReady: () => { window.hydrated = performance.now() - s; window.hydratedAt = performance.now(); resolve(); } }));
});
window.api = { select: (id) => flushSync(() => ref.setSelected(id)) };
