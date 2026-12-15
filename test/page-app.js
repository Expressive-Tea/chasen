// A small app used by the page tests (Node SSR + real-browser checks).
export const defs = () => ({
  user: { value: { name: 'Ana' } },                                     // server
  title: { needs: ['user'], run: (v) => 'Hola, ' + v.user.name },      // server (derived from server)
  article: { value: ['Uno', 'Dos'] },                                   // server
  rows: { value: [{ id: 1, label: 'a' }, { id: 2, label: 'b' }], on: 'client' },
  tags: { value: ['x', 'y'], on: 'client' },
  selected: { value: 0, on: 'client' },
  open: { value: false, on: 'client' },
  count: { needs: ['rows'], run: (v) => v.rows.length },               // client (derived from client)
});
export const config = (g) => ({
  view: `<main>
    <h1>{title}</h1>
    <article each={paras}></article>
    <p if={open}>Rows: <b>{count}</b><span each={tags}></span></p>
    <p else>closed</p>
    <button class={open ? 'is-open' : 'is-closed'} title={user.name == 'Ana' && count} on:click={toggle}>toggle</button>
    <button class="rename" on:click={rename}>rename</button>
    <div each={rows}></div>
  </main>`,
  actions: {
    toggle: (e, v) => ({ open: !v.open }),
    rename: (e, v) => ({ rows: v.rows.map((r) => ({ ...r, label: r.label.toUpperCase() })) }), // same keys, new objects
  },
  lists: {
    paras: { items: 'article', key: (p) => p, fields: { text: { value: (p) => p } }, view: '<p>{text}</p>' },
    tags: { items: 'tags', key: (t) => t, fields: { t: { value: (t) => t } }, view: '<i>{t}</i>' },
    rows: {
      items: 'rows', key: (r) => r.id, needs: ['selected'],
      fields: { label: { value: (r) => r.label } },
      view: '<div class={selected == key ? "on" : ""} data-sel={selected}><span on:click={pick}>{label}</span><a on:click={drop}>x</a></div>',
      actions: { pick: (e, v, r) => ({ selected: r.key }), drop: (e, v, r) => ({ rows: v.rows.filter((x) => x.id !== r.key) }) },
    },
  },
});
