import { hydrate, flushSync } from 'svelte';
import App from './App.svelte';
const s = performance.now();
const app = hydrate(App, { target: document.getElementById('root'), props: window.__DATA__ });
flushSync();
window.hydrated = performance.now() - s;
window.hydratedAt = performance.now();
window.api = { select: (id) => { app.select(id); flushSync(); } };
