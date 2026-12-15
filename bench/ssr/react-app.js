import { createElement as h, memo, useState, useLayoutEffect } from 'react';
export const ref = {};
const Row = memo(({ row, sel }) => h('div', { className: sel ? 'row danger' : 'row' }, h('span', null, row.id), h('span', null, row.label)));
export function App({ user, article, rows, onReady }) {
  const [selected, setSelected] = useState(0);
  ref.setSelected = setSelected;
  useLayoutEffect(() => { onReady?.(); }, []);
  return h('div', null,
    h('h1', null, 'Hola, ', user.name),
    h('article', null, article.map((p, i) => h('p', { key: i }, p))),
    h('div', { id: 'list' }, rows.map((r) => h(Row, { key: r.id, row: r, sel: selected === r.id }))));
}
