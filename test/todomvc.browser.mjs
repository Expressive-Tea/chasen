// End-to-end TodoMVC in real Chromium with real keyboard and mouse input. Run: npm run test:browser
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { serve } from '../examples/serve.mjs';

const server = serve(5199);
const browser = await chromium.launch();
const p = await browser.newPage();
const errors = [];
p.on('pageerror', (e) => errors.push(String(e)));
const path = process.argv[2] ?? '/examples/todomvc/';
await p.goto('http://localhost:5199' + path);
const titles = () => p.locator('.todo-list li label').allTextContents();
const count = () => p.locator('.todo-count').innerText();
// hashchange is async: retry an assertion briefly before failing.
const until = async (fn, expected, msg) => { let last; for (let i = 0; i < 50; i++) { last = await fn(); try { assert.deepEqual(last, expected); return; } catch {} await new Promise((r) => setTimeout(r, 20)); } assert.deepEqual(last, expected, msg); };

assert.equal(await p.locator('.main').count(), 0, 'no main section without todos');
assert.equal(await p.locator('.footer').count(), 0, 'no footer without todos');
for (const t of ['  buy tea  ', 'whisk matcha', 'drink']) { await p.locator('.new-todo').fill(t); await p.keyboard.press('Enter'); }
assert.deepEqual(await titles(), ['buy tea', 'whisk matcha', 'drink'], 'add trims');
assert.equal(await p.locator('.new-todo').inputValue(), '', 'input cleared');
assert.equal(await count(), '3 items left');

await p.locator('.todo-list li').nth(1).locator('.toggle').check();
assert.equal(await count(), '2 items left');
assert.equal(await p.locator('.todo-list li').nth(1).getAttribute('class'), 'completed');
assert.equal(await p.locator('.clear-completed').count(), 1, 'clear shows when something is done');

await p.click('a[href="#/active"]');
await until(titles, ['buy tea', 'drink'], 'active filter');
assert.equal(await p.locator('a[href="#/active"]').getAttribute('class'), 'selected');
await p.click('a[href="#/completed"]');
await until(titles, ['whisk matcha'], 'completed filter');
await p.click('a[href="#/"]');
await until(async () => (await titles()).length, 3, 'all filter');

// Edit: double-click, type, Enter saves; Escape cancels; empty deletes.
await p.locator('.todo-list li label').first().dblclick();
assert.equal(await p.locator('.todo-list li').first().getAttribute('class'), 'editing');
assert.equal(await p.evaluate(() => document.activeElement.className), 'edit', 'edit input focused');
await p.locator('.todo-list li .edit').first().fill('buy green tea');
await p.keyboard.press('Enter');
assert.deepEqual(await titles(), ['buy green tea', 'whisk matcha', 'drink']);
assert.equal(await p.locator('.todo-list li').first().getAttribute('class'), '');
await p.locator('.todo-list li label').nth(2).dblclick();
assert.equal(await p.evaluate(() => document.activeElement === document.querySelectorAll('.todo-list li .edit')[2]), true, 'focus follows the row being edited');
await p.locator('.todo-list li .edit').nth(2).fill('nope');
await p.keyboard.press('Escape');
assert.deepEqual(await titles(), ['buy green tea', 'whisk matcha', 'drink'], 'escape cancels');
await p.locator('.todo-list li label').nth(2).dblclick();
await p.locator('.todo-list li .edit').nth(2).fill('   ');
await p.keyboard.press('Enter');
assert.deepEqual(await titles(), ['buy green tea', 'whisk matcha'], 'empty title deletes');

// Toggle all, clear completed, destroy, persistence.
await p.locator('.toggle-all').check({ force: true });
assert.equal(await count(), '0 items left');
await p.locator('.toggle-all').uncheck({ force: true });
assert.equal(await count(), '2 items left');
await p.locator('.todo-list li').first().locator('.toggle').check();
assert.equal(await count(), '1 item left', 'singular');
await p.click('.clear-completed');
assert.deepEqual(await titles(), ['whisk matcha']);
assert.equal(await p.locator('.clear-completed').count(), 0);
await p.reload();
assert.deepEqual(await titles(), ['whisk matcha'], 'persisted');
await p.locator('.todo-list li').first().hover();
await p.locator('.todo-list li .destroy').first().click();
assert.equal(await p.locator('.main').count(), 0, 'main hidden again');
// The graph inspector (?inspect): renders the graph and explains the last update.
await p.goto('http://localhost:5199' + path + '?inspect');
await p.locator('.new-todo').fill('graph'); await p.keyboard.press('Enter');
assert.ok(Number((await p.locator('[data-n]').innerText()).split(' ')[0]) > 5, 'inspector draws the graph');
assert.match(await p.locator('[data-why]').innerText(), /<- \(.*todos/, 'inspector explains the update');
assert.deepEqual(errors, []);
await browser.close();
server.close();
console.log('todomvc ok', path);
