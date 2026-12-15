import { graph, page } from '/src/index.js';

const KEY = 'todos-chasen';
const fromHash = () => ({ '#/active': 'active', '#/completed': 'completed' })[location.hash] ?? 'all';
let nextId = Date.now();

// The whole app state is a graph. Everything else is derived from two sources: todos and filter.
const g = graph({
  todos: { value: JSON.parse(localStorage.getItem(KEY) ?? '[]'), on: 'client' },
  filter: { value: fromHash(), on: 'client' },
  visible: { needs: ['todos', 'filter'], run: ({ todos, filter }) => (filter === 'all' ? todos : todos.filter((t) => t.done === (filter === 'completed'))) },
  left: { needs: ['todos'], run: ({ todos }) => todos.filter((t) => !t.done).length },
  hasTodos: { needs: ['todos'], run: ({ todos }) => todos.length > 0 },
  hasCompleted: { needs: ['todos', 'left'], run: ({ todos, left }) => todos.length > left },
  allDone: { needs: ['todos', 'left'], run: ({ todos, left }) => todos.length > 0 && left === 0 },
});

const mapTodo = (todos, id, fn) => todos.map((t) => (t.id === id ? fn(t) : t));

const app = page(g, document.getElementById('app'), {
  view: `<section class="todoapp">
    <header class="header">
      <h1>todos</h1>
      <input class="new-todo" placeholder="What needs to be done?" autofocus on:keydown={add}>
    </header>
    <section class="main" if={hasTodos}>
      <input id="toggle-all" class="toggle-all" type="checkbox" checked={allDone} on:change={toggleAll}>
      <label for="toggle-all">Mark all as complete</label>
      <ul class="todo-list" each={items}></ul>
    </section>
    <footer class="footer" if={hasTodos}>
      <span class="todo-count"><strong>{left}</strong> <span>{left == 1 ? 'item left' : 'items left'}</span></span>
      <ul class="filters">
        <li><a class={filter == 'all' ? 'selected'} href="#/">All</a></li>
        <li><a class={filter == 'active' ? 'selected'} href="#/active">Active</a></li>
        <li><a class={filter == 'completed' ? 'selected'} href="#/completed">Completed</a></li>
      </ul>
      <button class="clear-completed" if={hasCompleted} on:click={clear}>Clear completed</button>
    </footer>
  </section>`,
  actions: {
    add(e, { todos }) {
      if (e.key !== 'Enter') return;
      const title = e.target.value.trim();
      if (!title) return;
      e.target.value = '';
      return { todos: [...todos, { id: nextId++, title, done: false }] };
    },
    toggleAll: (e, { todos }) => ({ todos: todos.map((t) => ({ ...t, done: e.target.checked })) }),
    clear: (e, { todos }) => ({ todos: todos.filter((t) => !t.done) }),
  },
  lists: {
    items: {
      items: 'visible',
      key: (t) => t.id,
      fields: {
        title: { value: (t) => t.title },
        done: { value: (t) => t.done },
        editing: { value: () => false },
      },
      view: `<li class={editing ? 'editing' : done ? 'completed' : ''}>
        <div class="view">
          <input class="toggle" type="checkbox" checked={done} on:change={toggle}>
          <label on:dblclick={edit}>{title}</label>
          <button class="destroy" on:click={destroy}></button>
        </div>
        <input class="edit" value={title} on:keydown={editKey} on:focusout={save}>
      </li>`,
      actions: {
        toggle: (e, { todos }, r) => ({ todos: mapTodo(todos, r.key, (t) => ({ ...t, done: !t.done })) }),
        destroy: (e, { todos }, r) => ({ todos: todos.filter((t) => t.id !== r.key) }),
        edit(e, v, r) {
          queueMicrotask(() => { const input = r.el.querySelector('.edit'); input.value = r.title; input.focus(); });
          return { editing: true };
        },
        editKey(e, v, r) {
          if (e.key === 'Enter') e.target.blur();                       // focusout saves
          if (e.key === 'Escape') { e.target.value = r.title; return { editing: false }; }
        },
        save(e, { todos }, r) {
          if (!r.editing) return;
          const title = e.target.value.trim();
          if (!title) return { todos: todos.filter((t) => t.id !== r.key) };
          return { editing: false, todos: mapTodo(todos, r.key, (t) => ({ ...t, title })) };
        },
      },
    },
  },
});

app.mount();
g.on('todos', (todos) => localStorage.setItem(KEY, JSON.stringify(todos)));
addEventListener('hashchange', () => g.set({ filter: fromHash() }));
window.chasen = { g };
