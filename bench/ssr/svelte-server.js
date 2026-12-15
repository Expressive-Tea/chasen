import { render as r } from 'svelte/server';
import App from './App.svelte';
export function render(data) { const out = r(App, { props: data }); return { head: out.head, html: out.body, payload: data }; }
