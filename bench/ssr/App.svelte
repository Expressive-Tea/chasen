<script>
  let { user, article, rows: initial } = $props();
  class Row { label = $state(''); constructor(id, label) { this.id = id; this.label = label; } }
  let rows = $state.raw(initial.map((d) => new Row(d.id, d.label)));
  let selected = $state(0);
  export function select(id) { selected = id; }
</script>
<h1>Hola, {user.name}</h1><article>{#each article as p}<p>{p}</p>{/each}</article><div id="list">{#each rows as row (row.id)}<div class={selected === row.id ? 'row danger' : 'row'}><span>{row.id}</span><span>{row.label}</span></div>{/each}</div>
