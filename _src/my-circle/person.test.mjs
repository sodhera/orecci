// node --test _src/my-circle/person.test.mjs

import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readdir, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { after, test } from 'node:test';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_5 like Mac OS X) AppleWebKit/605.1.15';
const ANDROID = 'Mozilla/5.0 (Linux; Android 16; Pixel 8) AppleWebKit/537.36';
const COMPUTER = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15';

// Answers the way Supabase does, with whoever a test puts here.
let people = [];
let isDown = false;
let asked;
let key;
const backend = createServer((request, response) => {
  asked = new URL(request.url, 'http://localhost').searchParams;
  key = request.headers.apikey;
  response.statusCode = isDown ? 503 : 200;
  response.end(JSON.stringify(people.filter((one) => `eq.${one.username}` === asked.get('username'))));
}).listen(0);
await once(backend, 'listening');
after(() => backend.close());

process.env.MY_CIRCLE_SUPABASE_URL = `http://localhost:${backend.address().port}`;
process.env.MY_CIRCLE_SUPABASE_KEY = 'the key from Vercel';
const { default: person, STORES } = await import('../../api/my-circle/person.mjs');

async function open(username, browser = IPHONE) {
  const response = { headers: {}, setHeader(name, value) { this.headers[name] = value; }, end(html) { this.html = html; } };
  await person({ query: { username }, headers: { 'user-agent': browser } }, response);
  return response;
}

const theo = { display_name: 'Theo Okafor', username: 'theo_ok', avatar_url: null };

/** Where the buttons on a page go. */
const links = async (browser, username = 'theo_ok') =>
  (await open(username, browser)).html.match(/(?<=class="get" href=")[^"]+/g) ?? [];

/** Whether Google Play has the app changes one day, so the tests don't depend on it. */
function onGooglePlay(context, url) {
  const before = STORES.android;
  STORES.android = url;
  context.after(() => { STORES.android = before; });
}

test('shows a first name, the username and the picture, and asks for nothing else', async () => {
  const picture = `${process.env.MY_CIRCLE_SUPABASE_URL}/storage/v1/object/public/profile-images/theo.jpg`;
  people = [{ ...theo, avatar_url: picture }];
  const { statusCode, html } = await open('Theo_OK');
  assert.equal(statusCode, 200);
  assert.match(html, /<h1>Theo wants to do habits with you\.<\/h1>/);
  assert.match(html, /@<b>theo_ok<\/b>/);
  assert.ok(html.includes(`<img src="${picture}"`));
  assert.ok(html.includes(`<meta property="og:image" content="${picture}">`));
  assert.ok(!html.includes('Okafor'));
  assert.equal(asked.get('select'), 'display_name,username,avatar_url');
  assert.equal(key, 'the key from Vercel');
});

test('has the button for the phone it’s opened on, and both on a computer', async (context) => {
  const play = 'https://play.google.com/store/apps/details?id=com.sulav.showup';
  onGooglePlay(context, play);
  people = [theo];
  assert.match(STORES.iphone, /^https:\/\/apps\.apple\.com\//);
  assert.deepEqual(await links(IPHONE), [STORES.iphone]);
  assert.deepEqual(await links(ANDROID), [play]);
  assert.deepEqual(await links(COMPUTER), [STORES.iphone, play]);
  assert.match((await open('theo_ok', ANDROID)).html, /Then look for .*theo_ok/);
});

test('says so on Android while the app isn’t there, instead of a button that leads nowhere', async (context) => {
  onGooglePlay(context, null);
  people = [theo];
  const { statusCode, html } = await open('theo_ok', ANDROID);
  assert.equal(statusCode, 200);
  assert.match(html, /<h1>Theo wants to do habits with you\.<\/h1>/);
  assert.match(html, /<p>My Circle isn’t on Android yet\.<\/p>/);
  assert.ok(!html.includes('Then look for'));
  assert.deepEqual(await links(ANDROID), []);
  assert.deepEqual(await links(ANDROID, 'nobody_here'), []);
  assert.deepEqual(await links(IPHONE), [STORES.iphone]);
  assert.deepEqual(await links(COMPUTER), [STORES.iphone]);
});

test('someone without a picture has their letter, in their colour from the app', async () => {
  people = [{ display_name: 'Jonas Weir', username: 'jweir', avatar_url: null }];
  const { html } = await open('jweir');
  assert.match(html, /<div class="face yellow" aria-hidden="true">J<\/div>/);
  assert.match(html, /og:image" content="https:\/\/www\.orecci\.com\/my-circle\/share\.png"/);
});

test('a name is only ever text, and a picture only ever ours', async () => {
  people = [{ ...theo, display_name: '<script>alert(1)</script>', avatar_url: 'https://example.com/pixel.gif' }];
  const { html } = await open('theo_ok');
  assert.ok(!html.includes('<script'));
  assert.ok(!html.includes('example.com'));
});

test('says so when nobody has the username', async () => {
  people = [];
  for (const username of ['theo_ok', 'ab', '../../etc', '<b>', undefined]) {
    const { statusCode, html } = await open(username);
    assert.equal(statusCode, 404);
    assert.match(html, /This link doesn’t lead to anyone/);
  }
});

test('still works when the backend doesn’t', async (context) => {
  context.mock.method(console, 'error', () => {});
  isDown = true;
  const { statusCode, html } = await open('theo_ok');
  isDown = false;
  assert.equal(statusCode, 200);
  assert.match(html, /<h1>theo_ok wants to do habits with you\.<\/h1>/);
  assert.match(html, /class="get"/);
});

test('nothing on My Circle’s pages counts who visits, as the privacy policy promises', async () => {
  const folder = path.join(import.meta.dirname, '../../my-circle');
  const pages = (await readdir(folder)).filter((file) => file.endsWith('.html'));
  assert.equal(pages.length, 4);
  for (const page of pages) assert.doesNotMatch(await readFile(path.join(folder, page), 'utf8'), /<script[^>]* src=/, page);
  people = [theo];
  assert.doesNotMatch((await open('theo_ok')).html, /<script/);
});
