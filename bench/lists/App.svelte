<script>
  class Row { label = $state(''); constructor(id, label) { this.id = id; this.label = label; } }
  let rows = $state.raw([]);
  let selected = $state(0);
  const mk = (d) => new Row(d.id, d.label);
  export function run(data) { rows = data.map(mk); }
  export function append(data) { rows = [...rows, ...data.map(mk)]; }
  export function update10() { for (let i = 0; i < rows.length; i += 10) rows[i].label += ' !!!'; }
  export function select(id) { selected = id; }
  export function swap() { const r = rows.slice(); [r[1], r[998]] = [r[998], r[1]]; rows = r; }
  export function remove(idx) { rows = rows.toSpliced(idx, 1); }
  export function clear() { rows = []; }
</script>
{#each rows as row (row.id)}<div class={selected === row.id ? 'row danger' : 'row'}><span>{row.id}</span><span onclick={() => (selected = row.id)}>{row.label}</span><span class="x" onclick={() => (rows = rows.filter((x) => x !== row))}>x</span></div>{/each}
