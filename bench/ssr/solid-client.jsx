import { hydrate } from '@solidjs/web';
import { flush } from 'solid-js';
import { App, api } from './solid-app.jsx';
import * as mod from './solid-app.jsx';
const s = performance.now();
hydrate(() => <App data={window.__DATA__} />, document.getElementById('root'));
flush();
window.hydrated = performance.now() - s;
window.api = { select: (id) => { mod.api.setSelected(id); flush(); } };
