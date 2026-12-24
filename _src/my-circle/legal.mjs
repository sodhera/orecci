// Makes My Circle's privacy policy and terms out of the texts in the app's repository, so that both say
// the same. It writes the sources in _src/static/my-circle, and the build makes the pages from those:
//
//   node _src/my-circle/legal.mjs ../accountability-app/docs
//   node _src/build.mjs

import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const DOCS = process.argv[2];
const PAGES = [
  ['privacy-policy.md', 'privacy-policy.html', 'Privacy Policy'],
  ['terms-of-use.md', 'terms-of-service.html', 'Terms of Use'],
];

function inline(words) {
  const html = words
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/`([^`\s]+@[^`\s]+)`/g, '<a href="mailto:$1">$1</a>')
    .replace(/`(https:[^`\s]+)`/g, '<a href="$1">$1</a>');
  // Better no page than one with the wrong words on it.
  if (/[`*]|\]\(/.test(html)) throw new Error(`This script doesn’t know that kind of Markdown: ${words}`);
  return html;
}

function block(lines) {
  const [, marks, title] = lines.match(/^(#{1,3}) (.+)$/) ?? [];
  if (title) return `<h${marks.length}>${inline(title)}</h${marks.length}>`;
  if (lines.startsWith('- ')) return `<ul>${lines.slice(2).split('\n- ').map((item) => `<li>${inline(item)}</li>`).join('')}</ul>`;
  return `<p${lines.startsWith('Last updated: ') ? ' class="meta-info"' : ''}>${inline(lines)}</p>`;
}

for (const [from, to, title] of PAGES) {
  const text = readFileSync(path.join(DOCS, from), 'utf8').trim();
  const [, date] = text.match(/^Last updated: (.+)$/m);
  const header = {
    title: `${title} | My Circle`,
    description: `${title} for My Circle, the app for doing habits with friends, by Sodhera Intelligence Private Limited.`,
    updated: new Date(`${date} UTC`).toISOString().slice(0, 10),
    app: 'my-circle',
    logo: 'my-circle-logo-1024.png',
    tabs: [...PAGES.map(([, page, label]) => [page, label]), ['support.html', 'Support']],
    main_class: 'doc-page',
    track: false,
  };
  writeFileSync(path.join(import.meta.dirname, '../static/my-circle', to), `<!--static
${JSON.stringify(header, null, 1)}
-->
        <div class="doc-content-wrap">
          <article class="legal-document">
${text.split(/\n{2,}/).map((lines) => `            ${block(lines)}`).join('\n')}
          </article>
        </div>
`);
}
