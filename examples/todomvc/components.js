// TodoMVC components, no build step: views are template strings.
// The same components as .html files (Vite plugin) are in ../todomvc-html/.
import { component } from '/src/index.js';

let nextId = Date.now();
const without = (todos, id) => todos.filter((t) => t.id !== id);
const update = (todos, id, change) => todos.map((t) => (t.id === id ? { ...t, ...change } : t));

export const Header = component({
  name: 'Header',
  props: ['todos'],
  actions: {
    add({ todos }, e) {
      const title = e.target.value.trim();
      if (e.key !== 'Enter' || !title) return;
      e.target.value = '';
      return { todos: [...todos, { id: nextId++, title, done: false }] };
    },
  },
  view: `<header class="header">
    <h1>todos</h1>
    <input class="new-todo" placeholder="What needs to be done?" autofocus on:keydown={add}>
  </header>`,
});

export const TodoItem = component({
  name: 'TodoItem',
  props: ['todo', 'todos'],                  // the first prop receives the list item
  state: { editing: false },
  actions: {
    toggle: ({ todo, todos }) => ({ todos: update(todos, todo.id, { done: !todo.done }) }),
    destroy: ({ todo, todos }) => ({ todos: without(todos, todo.id) }),
    edit: () => ({ editing: true }),
    keys({ todo }, e) {
      if (e.key === 'Enter') e.target.blur();                    // focusout saves
      if (e.key === 'Escape') { e.target.value = todo.title; return { editing: false }; }
    },
    save({ todo, todos, editing }, e) {
      if (!editing) return;
      const title = e.target.value.trim();
      return { editing: false, todos: title ? update(todos, todo.id, { title }) : without(todos, todo.id) };
    },
  },
  view: `<li class={editing ? 'editing' : todo.done ? 'completed' : ''}>
    <div class="view">
      <input class="toggle" type="checkbox" checked={todo.done} on:change={toggle}>
      <label on:dblclick={edit}>{todo.title}</label>
      <button class="destroy" on:click={destroy}></button>
    </div>
    <input class="edit" value={todo.title} focus={editing} on:keydown={keys} on:focusout={save}>
  </li>`,
});

export const Footer = component({
  name: 'Footer',
  props: ['todos', 'filter'],
  derived: {
    left: ({ todos }) => todos.filter((t) => !t.done).length,
    anyDone: ({ todos, left }) => todos.length > left,
  },
  actions: { clear: ({ todos }) => ({ todos: todos.filter((t) => !t.done) }) },
  view: `<footer class="footer">
    <span class="todo-count"><strong>{left}</strong> <span>{left == 1 ? 'item left' : 'items left'}</span></span>
    <ul class="filters">
      <li><a class={filter == 'all' ? 'selected'} href="#/">All</a></li>
      <li><a class={filter == 'active' ? 'selected'} href="#/active">Active</a></li>
      <li><a class={filter == 'completed' ? 'selected'} href="#/completed">Completed</a></li>
    </ul>
    <button class="clear-completed" if={anyDone} on:click={clear}>Clear completed</button>
  </footer>`,
});

export const App = component({
  name: 'App',
  props: ['todos', 'filter'],
  derived: {
    visible: ({ todos, filter }) => (filter === 'all' ? todos : todos.filter((t) => t.done === (filter === 'completed'))),
    allDone: ({ todos }) => todos.length > 0 && todos.every((t) => t.done),
  },
  actions: { toggleAll: ({ todos }, e) => ({ todos: todos.map((t) => ({ ...t, done: e.target.checked })) }) },
  components: { Header, TodoItem, Footer },
  view: `<section class="todoapp">
    <Header todos={todos} />
    <section class="main" if={todos.length}>
      <input id="toggle-all" class="toggle-all" type="checkbox" checked={allDone} on:change={toggleAll}>
      <label for="toggle-all">Mark all as complete</label>
      <ul class="todo-list"><TodoItem each={visible} todos={todos} /></ul>
    </section>
    <Footer todos={todos} filter={filter} if={todos.length} />
  </section>`,
});
