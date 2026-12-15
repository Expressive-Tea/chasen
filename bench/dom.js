// Same DOM for chasen/solid/svelte: N rows (label + selected marker) and one chain output.
export function buildDom(container, n) {
  const labels = [], sels = [];
  const frag = document.createDocumentFragment();
  for (let i = 0; i < n; i++) {
    const row = document.createElement('div');
    const a = document.createElement('span'), b = document.createElement('span');
    row.append(a, b); frag.append(row); labels.push(a); sels.push(b);
  }
  const chainEl = document.createElement('p');
  frag.append(chainEl);
  container.append(frag);
  return { labels, sels, chainEl };
}
export const label = (i, r) => `row ${i} r${r}`;
