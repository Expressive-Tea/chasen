// Server Component: the article never ships as a component; the list is a client component.
import { makeData } from '../../ssr/data.js';
import List from './list.js';
export const dynamic = 'force-dynamic'; // render per request, like the other frameworks' SSR
export default function Page() {
  const { user, article, rows } = makeData();
  return (
    <>
      <h1>Hola, {user.name}</h1>
      <article>{article.map((p, i) => <p key={i}>{p}</p>)}</article>
      <List rows={rows} />
    </>
  );
}
