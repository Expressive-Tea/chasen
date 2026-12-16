import { graph, page } from '/src/index.js';
import { App } from './components.js';

const KEY = 'todos-chasen';
const fromHash = () => ({ '#/active': 'active', '#/completed': 'completed' })[location.hash] ?? 'all';

// The data the app needs: graph sources. App's props are wired to them by name.
const g = graph({
  todos: { value: JSON.parse(localStorage.getItem(KEY) ?? '[]'), on: 'client' },
  filter: { value: fromHash(), on: 'client' },
});
page(g, document.getElementById('app'), App).mount();

g.on('todos', (todos) => localStorage.setItem(KEY, JSON.stringify(todos)));
addEventListener('hashchange', () => g.set({ filter: fromHash() }));
window.chasen = { g };
if (location.search.includes('inspect')) import('/src/viz.js').then(({ inspect }) => inspect(g));
