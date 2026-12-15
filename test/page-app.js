// A small app used by the page tests (Node SSR + real-browser checks).
export const defs = () => ({
  user: { value: { name: 'Ana' } },                                     // server
  title: { needs: ['user'], run: (v) => 'Hola, ' + v.user.name },      // server (derived from server)
  article: { value: ['Uno', 'Dos'] },                                   // server
  rows: { value: [{ id: 1, label: 'a' }, { id: 2, label: 'b' }], on: 'client' },
  selected: { value: 0, on: 'client' },
  open: { value: false, on: 'client' },
  count: { needs: ['rows'], run: (v) => v.rows.length },               // client (derived from client)
});
export const config = (g) => ({
  view: `<main>
    <h1>{title}</h1>
    <article each={paras}></article>
    <p if={open}>Rows: <b>{count}</b></p>
    <button on:click={toggle}>toggle</button>
    <div each={rows}></div>
  </main>`,
  actions: { toggle: (e, v) => ({ open: !v.open }) },
  lists: {
    paras: { items: 'article', key: (p) => p, fields: { text: { value: (p) => p } }, view: '<p>{text}</p>' },
    rows: {
      items: 'rows', key: (r) => r.id, needs: ['selected'],
      fields: { label: { value: (r) => r.label }, cls: { needs: ['selected'], run: (r, v) => (v.selected === r.key ? 'on' : '') } },
      view: '<div class={cls}><span on:click={pick}>{label}</span><a on:click={drop}>x</a></div>',
      actions: { pick: (r) => ({ selected: r.key }), drop: (r) => ({ rows: g.values.rows.filter((x) => x.id !== r.key) }) },
    },
  },
});
