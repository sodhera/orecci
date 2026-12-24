// Someone's own page, orecci.com/my-circle/@theo_ok. It's what an invite from My Circle is. A phone that has
// the app opens the link there. Everyone else gets this: who is asking, one button to the right store,
// and the username to look for once they have it. A phone the app doesn't exist for gets told so.
//
// It only shows what anyone can look up anyway, and less of it: a first name, the username and the
// picture. There's no JavaScript, no cookie, and nothing here counts or follows visitors.

const SITE = 'https://www.orecci.com/my-circle';
const BACKEND = process.env.MY_CIRCLE_SUPABASE_URL ?? 'https://swspcdmrevehxtrpsexc.supabase.co';
// The app's key for it. This repository is public, so the key is set in Vercel instead (see the README in
// _src/my-circle). Without it a page still works, but only knows the username that's in the link.
const KEY = process.env.MY_CIRCLE_SUPABASE_KEY;

export const STORES = {
  iphone: 'https://apps.apple.com/app/id6761765053',
  // The app isn't public on Google Play yet, so its page there says "Not Found". Once it is, put
  // 'https://play.google.com/store/apps/details?id=com.sulav.showup' here.
  android: null,
};

export default async function handler(request, response) {
  const username = String(request.query.username ?? '').toLowerCase();
  const person = /^[a-z0-9_]{3,20}$/.test(username) ? await find(username) : null;

  response.statusCode = person ? 200 : 404;
  response.setHeader('Content-Type', 'text/html; charset=utf-8');
  // A new picture shows at once, and so does a deleted account.
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('X-Robots-Tag', 'noindex');
  response.setHeader('Referrer-Policy', 'no-referrer');
  response.setHeader(
    'Content-Security-Policy',
    `default-src 'none'; style-src 'self'; img-src 'self' ${BACKEND}; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
  );
  const button = stores(request.headers['user-agent'] ?? '');
  response.end(person ? personPage(person, button) : nobodyPage(button));
}

/** Null when nobody has the username. */
async function find(username) {
  const url = new URL('/rest/v1/profiles', BACKEND);
  url.search = new URLSearchParams({
    select: 'display_name,username,avatar_url',
    username: `eq.${username}`,
    limit: '1',
  });
  try {
    if (!KEY) throw new Error('MY_CIRCLE_SUPABASE_KEY is missing');
    const answer = await fetch(url, { headers: { apikey: KEY }, signal: AbortSignal.timeout(4000) });
    if (!answer.ok) throw new Error(`status ${answer.status}`);
    const [person] = await answer.json();
    return person ?? null;
  } catch (error) {
    // The username is all anyone needs to go on, and it's in the link.
    console.error('Could not look up who sent an invite:', error.message);
    return { display_name: '', username, avatar_url: null };
  }
}

function personPage(person, button) {
  const fullName = person.display_name.trim() || person.username;
  const name = fullName.split(/\s+/)[0];
  // Pictures are only ever in our own storage. Anything else in that column was put there by hand.
  const picture = person.avatar_url?.startsWith(`${BACKEND}/`) ? person.avatar_url : null;

  return page({
    title: `${name} wants to do habits with you`,
    description: `Get My Circle, then look for @${person.username}.`,
    picture,
    body: `
  <div class="face ${hue(fullName)}" aria-hidden="true">${escape(initial(fullName))}${picture ? `<img src="${escape(picture)}" alt="">` : ''}</div>
  <h1>${escape(name)} wants to do habits with you.</h1>
  ${button ? `${button}
  <p>Then look for <span class="username">@<b>${person.username}</b></span></p>` : '<p>My Circle isn’t on Android yet.</p>'}`,
  });
}

function nobodyPage(button) {
  return page({
    title: 'This link doesn’t lead to anyone',
    description: 'Ask your friend for a new one.',
    body: `
  <h1>This link doesn’t lead to anyone.</h1>
  <p>Ask your friend for a new one.</p>
  ${button}`.trimEnd(),
  });
}

/** One button for the phone in hand. A computer has no right store, and an iPad can pass for one. */
function stores(browser) {
  if (/android/i.test(browser)) return get(STORES.android, 'Get My Circle');
  if (/iphone|ipad|ipod/i.test(browser)) return get(STORES.iphone, 'Get My Circle');
  return `${get(STORES.iphone, 'My Circle for iPhone')}\n  ${get(STORES.android, 'My Circle for Android')}`.trimEnd();
}

/** Nothing without a store to go to. */
const get = (store, label) => (store ? `<a class="get" href="${escape(store)}">${LOGO}${label}</a>` : '');

/** The app's logo (LogoMark.swift). Its last stroke takes the colour of the text beside it. */
const LOGO = `<svg viewBox="166 191 692 642" fill="none" stroke-width="100" stroke-linecap="round" aria-hidden="true">
    <mask id="gap" maskUnits="userSpaceOnUse" x="166" y="191" width="692" height="642"><path fill="#fff" d="M166 191h692v642H166z"/><path stroke="#000" stroke-width="172" d="M216 690.2C402 623.2 612 498 808 405.1"/></mask>
    <g mask="url(#gap)"><path stroke="#FF8A3D" d="M302 396.4C314 508.8 328 638.4 346 763.6"/><path stroke="#FFC93C" d="M430 258.2C432 433.2 440 616.8 448 780.9"/><path stroke="#2EC4B6" d="M572 240.9C570 422.4 564 616.8 558 783.1"/><path stroke="#5B8DF9" d="M708 325.2C702 476.4 684 638.4 660 772.3"/></g>
    <path stroke="currentColor" d="M216 690.2C402 623.2 612 498 808 405.1"/>
  </svg>`;

/** The colour someone without a picture has in the app, worked out the same way (Hue.swift). */
function hue(text) {
  const seed = [...text].reduce((sum, letter) => (sum * 31 + letter.codePointAt(0)) & 0xffff, 0) % 97;
  return ['orange', 'yellow', 'teal', 'sky', 'blue', 'violet'][seed % 6];
}

const initial = (text) => [...new Intl.Segmenter().segment(text)][0].segment.toUpperCase();

const escape = (text) => text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);

function page({ title, description, picture, body }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)}</title>
<meta name="description" content="${escape(description)}">
<meta property="og:title" content="${escape(title)}">
<meta property="og:description" content="${escape(description)}">
<meta property="og:image" content="${escape(picture ?? `${SITE}/share.png`)}">
<meta property="og:site_name" content="My Circle">
<link rel="icon" href="/my-circle/icon.svg">
<link rel="stylesheet" href="/my-circle/invite.css">
</head>
<body>
<main>${body}
</main>
</body>
</html>
`;
}
