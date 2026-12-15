import { mount as m, unmount, flushSync } from 'svelte';
import App from './App.svelte';
let app;
const op = (name) => (...a) => { app[name](...a); flushSync(); };
export function mount(c) { app = m(App, { target: c }); flushSync(); }
export const run = op('run'), append = op('append'), update10 = op('update10'), select = op('select'), swap = op('swap'), remove = op('remove'), clear = op('clear');
export function destroy() { unmount(app); }
