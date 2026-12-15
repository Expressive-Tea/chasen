import { createElement as h } from 'react';
import { renderToString } from 'react-dom/server';
import { App } from './react-app.js';
export function render(data) { return { head: '', html: renderToString(h(App, data)), payload: data }; }
