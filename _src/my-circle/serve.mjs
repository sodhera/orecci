// This website on your computer, put together the way Vercel does it, as far as My Circle needs that:
//
//   node _src/my-circle/serve.mjs        then open http://localhost:4173/my-circle/
//
// Someone's page needs the app's backend. The README next to this file says how to try it with made-up people.

import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import person from '../../api/my-circle/person.mjs';

const ROOT = path.join(import.meta.dirname, '../..');
const PORT = process.env.PORT ?? 4173;
const TYPES = {
  '.css': 'text/css', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.woff2': 'font/woff2',
};
const { rewrites, headers } = JSON.parse(await readFile(path.join(ROOT, 'vercel.json'), 'utf8'));

createServer(async (request, response) => {
  const { pathname, search } = new URL(request.url, `http://localhost:${PORT}`);
  const isWellKnown = pathname.startsWith('/.well-known/');

  if (!isWellKnown && !pathname.endsWith('/') && !path.extname(pathname)) {
    return response.writeHead(308, { Location: `${pathname}/${search}` }).end();
  }

  for (const { source } of rewrites) {
    const match = pathname.match(new RegExp(`^${source.replace(/:(\w+)/g, '(?<$1>[^/]+)')}$`));
    if (!match) continue;
    request.query = { ...match.groups };
    return person(request, response);
  }

  const file = pathname.endsWith('/') ? `${pathname}index.html` : pathname;
  try {
    const content = await readFile(path.join(ROOT, file));
    response.setHeader('Content-Type', TYPES[path.extname(file)] ?? 'application/octet-stream');
    for (const rule of headers) {
      if (rule.source === pathname) for (const { key, value } of rule.headers) response.setHeader(key, value);
    }
    response.end(content);
  } catch {
    response.writeHead(404, { 'Content-Type': TYPES['.html'] }).end(await readFile(path.join(ROOT, '404.html')));
  }
}).listen(PORT, () => console.log(`http://localhost:${PORT}/my-circle/`));
