'use client';
import { memo, useState, useLayoutEffect } from 'react';
import { flushSync } from 'react-dom';
const Row = memo(({ row, sel }) => <div className={sel ? 'row danger' : 'row'}><span>{row.id}</span><span>{row.label}</span></div>);
export default function List({ rows }) {
  const [selected, setSelected] = useState(0);
  useLayoutEffect(() => {
    window.hydratedAt = performance.now();
    window.api = { select: (id) => flushSync(() => setSelected(id)) };
  }, []);
  return <div id="list">{rows.map((r) => <Row key={r.id} row={r} sel={selected === r.id} />)}</div>;
}
