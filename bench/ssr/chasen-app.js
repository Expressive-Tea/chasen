// The whole page is one template. The article list needs only server data, so the graph places it on the server:
// plain HTML, not in the payload, not hydrated. The rows list needs client state, so it is hydrated.
export const defs = (data) => ({
  user: { value: data?.user },
  article: { value: data?.article },
  title: { needs: ['user'], run: (v) => 'Hola, ' + v.user.name },
  rows: { value: data?.rows, on: 'client' },
  selected: { value: 0, on: 'client' },
});
export const config = {
  view: '<div><h1>{title}</h1><article @each={paras}></article><div id="list" @each={rows}></div></div>',
  lists: {
    paras: { items: 'article', key: (p) => p, fields: { text: { value: (p) => p } }, view: '<p>{text}</p>' },
    rows: {
      items: 'rows', key: (it) => it.id, needs: ['selected'],
      fields: { label: { value: (it) => it.label }, cls: { needs: ['selected'], run: (r, v) => (v.selected === r.key ? 'row danger' : 'row') } },
      view: '<div class={cls}><span>{key}</span><span>{label}</span></div>',
    },
  },
};
