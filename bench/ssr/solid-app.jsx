import { createSignal, For } from 'solid-js';
export let api;
export function App(p) {
  const props = p.data;
  const [selected, setSelected] = createSignal(0);
  const rows = props.rows.map((d) => { const [label, setLabel] = createSignal(d.label); return { id: d.id, label, setLabel }; });
  api = { setSelected };
  return <>
    <h1>Hola, {props.user.name}</h1>
    <article><For each={props.article}>{(p) => <p>{typeof p === 'function' ? p() : p}</p>}</For></article>
    <div id="list"><For each={rows}>{(item) => { const row = typeof item === 'function' ? item() : item;
      return <div class={selected() === row.id ? 'row danger' : 'row'}><span>{row.id}</span><span>{row.label()}</span></div>; }}</For></div>
  </>;
}
