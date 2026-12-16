import 'todomvc-app-css/index.css';
import { graph, page } from '@expressive-tea/chasen';
import App from './App.html';

const KEY = 'todos-chasen';
const fromHash = () => ({ '#/active': 'active', '#/completed': 'completed' })[location.hash] ?? 'all';

const g = graph({
  todos: { value: JSON.parse(localStorage.getItem(KEY) ?? '[]'), on: 'client' },
  filter: { value: fromHash(), on: 'client' },
});
page(g, document.getElementById('app'), App).mount();

g.on('todos', (todos) => localStorage.setItem(KEY, JSON.stringify(todos)));
addEventListener('hashchange', () => g.set({ filter: fromHash() }));
window.chasen = { g };
if (location.search.includes('inspect')) import('@expressive-tea/chasen/viz').then(({ inspect }) => inspect(g));
