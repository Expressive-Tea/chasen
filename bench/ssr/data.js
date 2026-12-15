// Same page for every framework: server-only article (depends only on server data) + an interactive 1000-row list.
export function makeData() {
  const article = Array.from({ length: 100 }, (_, i) => `Paragraph ${i}: ` + 'Chasen builds the graph up front and runs only what a change touches. '.repeat(3));
  const rows = Array.from({ length: 1000 }, (_, i) => ({ id: i + 1, label: 'item ' + (i + 1) }));
  return { user: { name: 'Ana' }, article, rows };
}
