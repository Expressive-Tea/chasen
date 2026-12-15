import { renderToString, generateHydrationScript } from '@solidjs/web';
import { App } from './solid-app.jsx';
export function render(data) { return { head: generateHydrationScript(), html: renderToString(() => <App data={data} />), payload: data }; }
