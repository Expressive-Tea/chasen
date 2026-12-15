// Shared app definition: the same graph runs on server (SSR) and client (resume).
import { view } from '../src/graph.js';

export const defs = {
  user:     { value: { name: 'Ana', plan: 'pro' } },          // server source (would come from a server provider)
  prices:   { value: { pro: 12 } },                           // server source
  greeting: { needs: ['user'], run: ({ user }) => `Hola, ${user.name}` },
  price:    { needs: ['user', 'prices'], run: ({ user, prices }) => prices[user.plan] },
  seats:    { value: 1, on: 'client' },                       // client state
  total:    { needs: ['price', 'seats'], run: ({ price, seats }) => price * seats },
  doubled:  { needs: ['seats'], run: ({ seats }) => seats * 2 },
  check:    { needs: ['total', 'doubled'], run: ({ total, doubled }) => `${total}/${doubled}` }, // diamond on seats
};

export const page = view`<h1>${'greeting'}</h1><p>Seats: ${'seats'} - Total: $${'total'} - ${'check'}</p>`;
