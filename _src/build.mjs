// Builds the Speaking Coach pages on orecci.com from _src/content.
// Usage: node _src/build.mjs [--check]   (--check validates without writing)
// No dependencies. Output: speaking-coach/**, sitemap.xml, robots.txt, llms.txt, feed.xml, and every
// other page on orecci.com (home, 404, each app's legal pages) from _src/static/<path>.html, wrapped in
// the same header, footer and styles. Edit those sources, never the generated .html at the root. Documents
// copied from an app repo (VerseBlock's exports) go in as the <main> content with a <!--static {…} --> header.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(SRC);
const OUT = path.join(ROOT, 'speaking-coach');
const ORIGIN = 'https://www.orecci.com';
const BASE = '/speaking-coach';
const CHECK_ONLY = process.argv.includes('--check');
const FORCE = process.argv.includes('--force'); // write even with errors (drafts only)

export const LANGS = ['en', 'es', 'fr', 'de', 'it', 'pt', 'nl', 'pl', 'sv', 'tr', 'ru', 'uk', 'hi', 'ar', 'ja', 'ko', 'zh', 'id', 'fil', 'vi'];
const HREFLANG = { pt: 'pt-BR', zh: 'zh-Hans' };
const SPEECH_LANG = { en: 'en-US', es: 'es-ES', fr: 'fr-FR', de: 'de-DE', it: 'it-IT', pt: 'pt-BR', nl: 'nl-NL', pl: 'pl-PL', sv: 'sv-SE', tr: 'tr-TR', ru: 'ru-RU', uk: 'uk-UA', hi: 'hi-IN', ar: 'ar-SA', ja: 'ja-JP', ko: 'ko-KR', zh: 'zh-CN', id: 'id-ID', fil: 'fil-PH', vi: 'vi-VN' };
const RTL = new Set(['ar']);
// Sections in nav/home order. `pages` = loose pages served at /speaking-coach/<slug>/.
export const SECTIONS = ['tools', 'interview-questions', 'interview-questions-by-role', 'interviews', 'speeches', 'presentations', 'small-talk', 'guides', 'compare', 'best', 'glossary', 'pages'];
const NAV = ['interview-questions', 'speeches', 'small-talk', 'tools'];
const APP_STORE = 'https://apps.apple.com/app/id6767124039';
const PLAY = 'https://play.google.com/store/apps/details?id=com.sodhera.speakingcoach';
const CHATGPT = 'https://chatgpt.com/';
// App Store Connect's provider token (App Analytics → Campaigns). When set, App Store links carry a
// campaign per page type, so installs from these pages show up by campaign. Empty: plain links;
// App Store Connect still counts orecci.com under Web Referrers.
const APPLE_PROVIDER_TOKEN = '';
// PostHog's public project key (Sodhera, project 616125), the same one the apps use.
const POSTHOG_KEY = 'phc_ALgrnBzj9vrzd5ETJZPS3WSAPMGkBboz9dWHWwvaQmy2';
// Share card for links to Speaking Coach pages (1200×630).
const OG_IMAGE = '/speaking-coach-og.png';

// Store links that say where the visitor came from: Google Play keeps the UTM referrer for Play
// Console's acquisition reports; the App Store takes a campaign once the provider token is set.
// `place` is where on the page the button sits (top or end).
function storeLinks(p, lang, place) {
  const section = p.section || 'hub';
  const slug = p.slug || (p.hub ? 'hub' : 'home');
  const campaign = `${section}-${place}`.slice(0, 40);
  const referrer = `utm_source=orecci&utm_medium=website&utm_campaign=${campaign}&utm_content=${lang}-${slug}`.slice(0, 200);
  const appStore = APPLE_PROVIDER_TOKEN ? `${APP_STORE}?pt=${APPLE_PROVIDER_TOKEN}&ct=${encodeURIComponent(`orecci-${campaign}`)}&mt=8` : APP_STORE;
  return { appStore, play: `${PLAY}&referrer=${encodeURIComponent(referrer)}`, chatgpt: CHATGPT };
}
const TOOLS = new Set(['speech-checker', 'filler-counter', 'pace-checker', 'speech-length', 'role-questions']);

// The smart download link, www.orecci.com/download/ (the one link in the Instagram bio; /app/ is a short
// alias). iPhones and iPads go to the App Store, Android to Google Play with the Instagram campaign in the
// install referrer (Play Console → acquisition). Both happen twice: at Vercel's edge (vercel.json, before
// any page loads) and in the page's first script, which also catches iPads that say they are Macs. Bots,
// link previews, desktops and unknown systems get the page. ?os=ios / ?os=android force a store and
// ?stay (any value) always shows the page. No Apple campaign token until APPLE_PROVIDER_TOKEN is set.
const DOWNLOAD = {
  updated: '2026-12-20',
  appStore: APPLE_PROVIDER_TOKEN ? `https://apps.apple.com/app/speaking-coach/id6767124039?pt=${APPLE_PROVIDER_TOKEN}&ct=instagram-bio&mt=8` : 'https://apps.apple.com/app/speaking-coach/id6767124039',
  play: `${PLAY}&referrer=${encodeURIComponent('utm_source=instagram&utm_medium=bio&utm_campaign=profile_link')}`,
};
// Never redirected: crawlers and link-preview fetchers, several of which send an iPhone or Android user
// agent (Googlebot, Applebot, Lighthouse). Matched as parts of a word, any case. Deliberately not "Telegram",
// "LinkedIn" or "Twitter": their apps' own in-app browsers add those names for real people; their preview
// fetchers (TelegramBot, LinkedInBot, Twitterbot) are caught by "bot".
const BOT_WORDS = ['bot', 'crawl', 'spider', 'slurp', 'facebookexternalhit', 'facebot', 'meta-external', 'whatsapp', 'slack-imgproxy', 'embedly', 'iframely', 'lighthouse', 'headless', 'inspectiontool', 'pagerenderer', 'mediapartners', 'skypeuripreview', 'bingpreview'];
// Vercel's has/missing values are regular expressions; spelling each letter as [aA] keeps them
// case-insensitive without relying on an engine flag.
const anyCase = (w) => w.replace(/[a-z]/g, (c) => `[${c}${c.toUpperCase()}]`);
const UA_IOS = 'iPhone|iPad|iPod';
const UA_ANDROID = 'Android';
function downloadRedirects() {
  const stay = { type: 'query', key: 'stay' };
  const notBot = { type: 'header', key: 'user-agent', value: `.*(?:${BOT_WORDS.map(anyCase).join('|')}).*` };
  const temp = { permanent: false };
  return [
    { source: '/app', destination: '/download/', statusCode: 301 },
    { source: '/app/', destination: '/download/', statusCode: 301 },
    { source: '/download/', has: [{ type: 'query', key: 'os', value: 'ios' }], missing: [stay], destination: DOWNLOAD.appStore, ...temp },
    { source: '/download/', has: [{ type: 'query', key: 'os', value: 'android' }], missing: [stay], destination: DOWNLOAD.play, ...temp },
    { source: '/download/', has: [{ type: 'header', key: 'user-agent', value: `.*(?:${UA_IOS}).*` }], missing: [stay, notBot], destination: DOWNLOAD.appStore, ...temp },
    { source: '/download/', has: [{ type: 'header', key: 'user-agent', value: `.*${anyCase('android')}.*` }], missing: [stay, notBot], destination: DOWNLOAD.play, ...temp },
  ];
}

// Store buttons: one look everywhere (black badge-style pill, store glyph, two lines when the label ends
// with the store's name). `label` is the full accessible text ("Get it on the App Store").
const STORE_ICON = {
  app_store: '<svg class="store-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701"/></svg>',
  google_play: '<svg class="store-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="currentColor" d="M22.018 13.298l-3.919 2.218-3.515-3.493 3.543-3.521 3.891 2.202a1.49 1.49 0 0 1 0 2.594zM1.337.924a1.486 1.486 0 0 0-.112.568v21.017c0 .217.045.419.124.6l11.155-11.087L1.337.924zm12.207 10.065l3.258-3.238L3.45.195a1.466 1.466 0 0 0-.946-.179l11.04 10.973zm0 2.067l-11 10.933c.298.036.612-.016.906-.183l13.324-7.54-3.23-3.21z"/></svg>',
};
function storeButton(store, href, label, extra = '') {
  const brand = store === 'app_store' ? 'App Store' : 'Google Play';
  const i = label.lastIndexOf(brand);
  const text = i > 0 && i + brand.length === label.length
    ? `<span class="store-text"><small>${esc(label.slice(0, i).trim())}</small><b>${brand}</b></span>`
    : `<span class="store-text"><b>${esc(label)}</b></span>`;
  return `<a class="store-btn" href="${esc(href)}" rel="noopener" data-store="${store}"${extra}>${STORE_ICON[store]}${text}</a>`;
}

const errors = [];
const warnings = [];
const err = (file, msg) => errors.push(`${file}: ${msg}`);
const warn = (file, msg) => warnings.push(`${file}: ${msg}`);

// ---------- parsing ----------
function parseFrontmatter(text, file) {
  const m = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!m) { err(file, 'missing --- frontmatter'); return { meta: {}, body: text }; }
  const meta = {};
  let listKey = null;
  for (const raw of m[1].split(/\r?\n/)) {
    if (!raw.trim() || raw.trim().startsWith('#')) continue;
    const item = raw.match(/^\s+-\s+(.*)$/);
    if (item && listKey) { meta[listKey].push(item[1].trim()); continue; }
    const kv = raw.match(/^([a-z_]+):\s*(.*)$/);
    if (!kv) { err(file, `bad frontmatter line: ${raw}`); continue; }
    const [, k, v] = kv;
    if (v === '' || v.startsWith('#')) { meta[k] = []; listKey = k; } else { meta[k] = unquote(v.trim()); listKey = null; }
  }
  return { meta, body: m[2] };
}
const unquote = (v) => (/^".*"$/.test(v) ? v.slice(1, -1).replace(/\\"/g, '"') : v.replace(/\s+#\s.*$/, ''));

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function inline(s, ctx) {
  let out = esc(s);
  out = out.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, t, href) => {
    const h = href.replace(/&amp;/g, '&');
    if (h.startsWith('/')) ctx.links.push(h);
    // A link to a Speaking Coach page that isn't written yet is shown as plain text.
    if (h.startsWith(BASE)) { const c = h.split('#')[0]; if (!allUrls.has(c.endsWith('/') ? c : c + '/')) return t; }
    const ext = /^https?:/.test(h) && !h.startsWith(ORIGIN);
    return `<a href="${esc(h)}"${ext ? ' rel="noopener" target="_blank"' : ''}>${t}</a>`;
  });
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>');
  return out;
}

// Markdown subset: ## / ### headings, paragraphs, - and 1. lists, pipe tables, > example boxes.
// "## FAQ" (any language: frontmatter faq_heading or the ui faq string) is pulled out as the FAQ.
function renderMarkdown(body, ctx) {
  const lines = body.replace(/\r/g, '').split('\n');
  const html = [];
  const faq = [];
  let i = 0;
  let inFaq = false;
  let curQ = null;
  const flushQ = () => { if (curQ) { faq.push(curQ); curQ = null; } };
  const isFaqHeading = (t) => ctx.faqHeadings.some((h) => t.trim().toLowerCase() === h.toLowerCase());
  const push = (s) => { if (inFaq && curQ) curQ.html.push(s); else if (!inFaq) html.push(s); };
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    let m;
    if ((m = line.match(/^##\s+(.*)$/))) {
      flushQ();
      if (isFaqHeading(m[1])) { inFaq = true; i++; continue; }
      inFaq = false;
      html.push(`<h2 id="${slugify(m[1])}">${inline(m[1], ctx)}</h2>`);
      ctx.headings.push(m[1]);
      i++; continue;
    }
    if ((m = line.match(/^###\s+(.*)$/))) {
      if (inFaq) { flushQ(); curQ = { q: m[1].trim(), html: [], text: [] }; i++; continue; }
      html.push(`<h3>${inline(m[1], ctx)}</h3>`); i++; continue;
    }
    if (/^\s*\|/.test(line)) {
      const rows = [];
      while (i < lines.length && /^\s*\|/.test(lines[i])) { rows.push(lines[i]); i++; }
      const cells = (r) => r.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
      const head = cells(rows[0]);
      const bodyRows = rows.slice(1).filter((r) => !/^\s*\|?\s*:?-{2,}/.test(r)).map(cells);
      push(`<div class="table-wrap"><table><thead><tr>${head.map((c) => `<th>${inline(c, ctx)}</th>`).join('')}</tr></thead><tbody>${bodyRows.map((r) => `<tr>${r.map((c) => `<td>${inline(c, ctx)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
      if (curQ) curQ.text.push(rows.join(' '));
      continue;
    }
    if (/^\s*[-*]\s+/.test(line) || /^\s*\d+[.)]\s+/.test(line)) {
      const ordered = /^\s*\d+[.)]\s+/.test(line);
      const items = [];
      while (i < lines.length && (/^\s*[-*]\s+/.test(lines[i]) || /^\s*\d+[.)]\s+/.test(lines[i]) || (/^\s{2,}\S/.test(lines[i]) && items.length))) {
        const l = lines[i];
        if (/^\s{2,}\S/.test(l) && !/^\s*([-*]|\d+[.)])\s+/.test(l)) items[items.length - 1] += ' ' + l.trim();
        else items.push(l.replace(/^\s*([-*]|\d+[.)])\s+/, ''));
        i++;
      }
      const tag = ordered ? 'ol' : 'ul';
      push(`<${tag}>${items.map((it) => `<li>${inline(inFaq ? it : autoLink(it, ctx), ctx)}</li>`).join('')}</${tag}>`);
      if (curQ) curQ.text.push(items.join(' '));
      continue;
    }
    if (/^>\s?/.test(line)) {
      const q = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) { q.push(lines[i].replace(/^>\s?/, '')); i++; }
      const paras = q.join('\n').split(/\n\s*\n/).map((p) => `<p>${inline(p.replace(/\n/g, ' '), ctx)}</p>`).join('');
      push(`<div class="example">${paras}</div>`);
      if (curQ) curQ.text.push(q.join(' '));
      continue;
    }
    const para = [];
    while (i < lines.length && lines[i].trim() && !/^(#{2,3}\s|\s*\||\s*[-*]\s+|\s*\d+[.)]\s+|>)/.test(lines[i])) { para.push(lines[i].trim()); i++; }
    const text = para.join(' ');
    push(`<p>${inline(inFaq ? text : autoLink(text, ctx), ctx)}</p>`);
    if (curQ) curQ.text.push(text);
  }
  flushQ();
  return { html: html.join('\n'), faq };
}

function slugify(s) {
  return s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 60) || 'section';
}
const plain = (s) => String(s).replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/\*\*?([^*]+)\*\*?/g, '$1');
const wordCount = (s, lang) => (['ja', 'zh'].includes(lang) ? Math.round(plain(s).replace(/\s/g, '').length / 2.5) : plain(s).split(/\s+/).filter(Boolean).length);

// ---------- load ----------
function loadUi(lang) {
  const f = path.join(SRC, 'content', lang, '_ui.json');
  if (!fs.existsSync(f)) return null;
  try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { err(f, `bad JSON: ${e.message}`); return null; }
}

const uiEn = loadUi('en');
const ui = {};
const pages = [];
for (const lang of LANGS) {
  const dir = path.join(SRC, 'content', lang);
  if (!fs.existsSync(dir)) continue;
  const u = loadUi(lang);
  if (!u) { err(dir, 'missing _ui.json'); continue; }
  ui[lang] = deepMerge(uiEn, u);
  for (const k of Object.keys(flatten(uiEn))) if (!(k in flatten(u))) warn(`${lang}/_ui.json`, `missing key ${k} (falls back to English)`);
  const files = [];
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (e.name.endsWith('.md')) files.push(p); } };
  walk(dir);
  for (const f of files) {
    const rel = path.relative(dir, f).replace(/\\/g, '/');
    const parts = rel.replace(/\.md$/, '').split('/');
    let section, slug;
    if (parts.length === 1 && parts[0] === 'home') { section = 'home'; slug = ''; }
    else if (parts.length === 2 && SECTIONS.includes(parts[0])) { [section, slug] = parts; }
    else { err(f, 'must be home.md or <section>/<slug>.md'); continue; }
    if (slug && !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) err(f, `slug "${slug}" must be lowercase a-z, 0-9 and hyphens`);
    const { meta, body } = parseFrontmatter(fs.readFileSync(f, 'utf8'), path.relative(ROOT, f));
    pages.push({ lang, section, slug, meta, body, file: path.relative(ROOT, f) });
  }
}

function flatten(o, p = '') { const r = {}; for (const [k, v] of Object.entries(o || {})) { if (v && typeof v === 'object' && !Array.isArray(v)) Object.assign(r, flatten(v, p + k + '.')); else r[p + k] = v; } return r; }
function deepMerge(a, b) { const r = { ...a }; for (const [k, v] of Object.entries(b || {})) r[k] = v && typeof v === 'object' && !Array.isArray(v) && a?.[k] && typeof a[k] === 'object' ? deepMerge(a[k], v) : v; return r; }

const urlOf = (lang, section, slug) => {
  const l = lang === 'en' ? '' : `/${lang}`;
  if (section === 'home') return `${BASE}${l}/`;
  if (section === 'pages') return `${BASE}${l}/${slug}/`;
  if (!slug) return `${BASE}${l}/${section}/`;
  return `${BASE}${l}/${section}/${slug}/`;
};
for (const p of pages) p.url = urlOf(p.lang, p.section, p.slug);

// Hubs: one per section with pages, per language.
const hubs = [];
for (const lang of Object.keys(ui)) {
  for (const s of SECTIONS) {
    if (s === 'pages') continue;
    const members = pages.filter((p) => p.lang === lang && p.section === s);
    if (members.length) hubs.push({ lang, section: s, url: urlOf(lang, s, ''), members, hub: true });
  }
}
const allUrls = new Set([...pages.map((p) => p.url), ...hubs.map((h) => h.url)]);
const byKey = new Map(pages.map((p) => [`${p.lang}|${p.section}|${p.slug}`, p]));

// ---------- automatic internal links ----------
// Every page links to a few pages of its own section, and some sections link across (questions to
// roles, best-of lists to comparisons). No page then depends on its hub alone to be found: half of
// each list is picked by rotation, so every page of a section is linked from the same number of
// pages, and the other half by shared words in slug and breadcrumb, so the links are relevant.
const CROSS = {
  'interview-questions': [['interview-questions-by-role', 6]],
  'interview-questions-by-role': [['interview-questions', 6]],
  interviews: [['interview-questions', 6]],
  best: [['compare', 30]],
  compare: [['best', 8]],
  glossary: [['guides', 4]],
  guides: [['glossary', 4]],
  presentations: [['guides', 4]],
  speeches: [['guides', 4]],
};
const bySection = new Map();
for (const p of pages) { const k = `${p.lang}|${p.section}`; if (!bySection.has(k)) bySection.set(k, []); bySection.get(k).push(p); }
for (const list of bySection.values()) list.sort((a, b) => a.slug.localeCompare(b.slug));
// Job families for the role pages (_src/role-families.json): a nurse page links to other healthcare
// roles first. Slugs alone ("web-developer", "software-engineer") don't show that they belong together.
const familyOf = new Map();
for (const [family, slugs] of Object.entries(JSON.parse(fs.readFileSync(path.join(SRC, 'role-families.json'), 'utf8')))) for (const slug of slugs) { if (familyOf.has(slug)) err('_src/role-families.json', `${slug} is in two families`); familyOf.set(slug, family); }
const docFreq = new Map();
const langSize = new Map();
for (const p of pages) {
  if (p.section === 'interview-questions-by-role') { p.family = familyOf.get(p.slug); if (!p.family) warn(p.file, 'role is in no family in _src/role-families.json'); }
  p.tokens = new Set(`${p.slug} ${p.meta.breadcrumb || ''}`.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2));
  for (const w of p.tokens) docFreq.set(`${p.lang}|${w}`, (docFreq.get(`${p.lang}|${w}`) || 0) + 1);
  langSize.set(p.lang, (langSize.get(p.lang) || 0) + 1);
}
function pickLinks(p, section, count, taken) {
  const pool = (bySection.get(`${p.lang}|${section}`) || []).filter((q) => q !== p && !taken.has(q.url));
  if (!pool.length) return [];
  count = Math.min(count, pool.length);
  const idx = Math.max(0, (bySection.get(`${p.lang}|${p.section}`) || []).indexOf(p));
  const turn = Math.ceil(count / 2);
  const start = section === p.section ? idx : idx * turn;
  const rotated = [];
  for (let i = 0; rotated.length < turn; i++) rotated.push(pool[(start + i) % pool.length]);
  const n = langSize.get(p.lang);
  // Ties go to the pages that follow this one, so the similar links also spread over the section.
  const after = (q) => (pool.indexOf(q) - start % pool.length + pool.length) % pool.length;
  const similar = pool.filter((q) => !rotated.includes(q)).map((q) => { let score = p.family && p.family === q.family ? 3 : 0; for (const w of q.tokens) if (p.tokens.has(w)) score += Math.log(n / docFreq.get(`${p.lang}|${w}`)); return [score, q]; })
    .filter(([score]) => score > 1.5).sort((a, b) => b[0] - a[0] || after(a[1]) - after(b[1])).slice(0, count - turn).map(([, q]) => q);
  const picks = [...similar, ...rotated];
  for (let i = turn; picks.length < count; i++) { const q = pool[(start + i) % pool.length]; if (!picks.includes(q)) picks.push(q); }
  return picks;
}

// Glossary terms are linked where a page first uses them (at most three per page), so each
// definition is one click from the pages that use the word.
const SKIP_TERMS = new Set(['pause', 'cadence']); // everyday words that mostly mean something else
const glossaryTerms = new Map();
for (const p of pages.filter((q) => q.section === 'glossary')) {
  const term = (p.meta.breadcrumb || '').toLowerCase().trim();
  if (!term || term.includes(',') || SKIP_TERMS.has(term)) continue;
  const pattern = term.split(/[\s-]+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[\\s-]');
  if (!glossaryTerms.has(p.lang)) glossaryTerms.set(p.lang, []);
  glossaryTerms.get(p.lang).push({ url: p.url, length: term.length, re: new RegExp(`(?<![\\p{L}\\p{N}-])${pattern}(?:s|es)?(?![\\p{L}\\p{N}-])`, 'iu') });
}
for (const list of glossaryTerms.values()) list.sort((a, b) => b.length - a.length);
const MD_LINK = /(\[[^\]]+\]\([^)\s]+\))/;
function autoLink(text, ctx) {
  if (!ctx.terms) return text;
  for (const term of ctx.terms) {
    if (ctx.autoLinks >= 3) break;
    if (ctx.linked.has(term.url)) continue;
    const parts = text.split(MD_LINK);
    for (let i = 0; i < parts.length; i += 2) {
      const m = term.re.exec(parts[i]);
      if (!m) continue;
      parts[i] = `${parts[i].slice(0, m.index)}[${m[0]}](${term.url})${parts[i].slice(m.index + m[0].length)}`;
      ctx.linked.add(term.url); ctx.autoLinks++;
      break;
    }
    text = parts.join('');
  }
  return text;
}

// ---------- validation of each page ----------
const REQUIRED = ['title', 'description', 'answer', 'updated'];
const titleSeen = new Map();
for (const p of pages) {
  for (const k of REQUIRED) if (!p.meta[k]) err(p.file, `missing ${k}`);
  if (p.meta.title && p.meta.title.length > 75) warn(p.file, `title is ${p.meta.title.length} chars (keep under 70)`);
  if (p.meta.description && (p.meta.description.length > 170 || p.meta.description.length < 50)) warn(p.file, `description is ${p.meta.description.length} chars (50–160)`);
  if (p.meta.updated && !/^\d{4}-\d{2}-\d{2}$/.test(p.meta.updated)) err(p.file, 'updated must be YYYY-MM-DD');
  const key = `${p.lang}|${(p.meta.title || '').toLowerCase()}`;
  if (titleSeen.has(key)) err(p.file, `duplicate title with ${titleSeen.get(key)}`); else titleSeen.set(key, p.file);
  if (p.meta.tool && !TOOLS.has(p.meta.tool)) err(p.file, `unknown tool ${p.meta.tool}`);
}

// ---------- templates ----------
function t(lang, key) { return key.split('.').reduce((o, k) => o?.[k], ui[lang]) ?? key.split('.').reduce((o, k) => o?.[k], uiEn) ?? key; }

function alternates(p) {
  if (p.hub) return Object.keys(ui).filter((l) => allUrls.has(urlOf(l, p.section, ''))).map((l) => [l, urlOf(l, p.section, '')]);
  return Object.keys(ui).map((l) => byKey.get(`${l}|${p.section}|${p.slug}`)).filter(Boolean).map((q) => [q.lang, q.url]);
}

// ---------- shared header and footer (every page on orecci.com) ----------
// The apps whose legal documents live on orecci.com, in the order the home page lists them.
const LEGAL_APPS = [['speakingcoach', 'Speaking Coach'], ['verseblock', 'VerseBlock'], ['sleepblock', 'SleepBlock'], ['journalblock', 'JournalBlock'], ['bhetam', 'Bhetam'], ['jyotish', 'Jyotish Baje'], ['pdf-all-in-one', 'PDF All-in-One'], ['gymblock', 'GymBlock'], ['my-circle', 'My Circle'], ['good-in-bed', 'Good in Bed']];

// Rough width of a label in Latin letters: CJK and other wide glyphs count double. Long labels hide
// the header's Get the app pill on small phones (it's in the menu too).
const labelWidth = (s) => [...s].reduce((n, c) => n + (/[\u1100-\u11ff\u2e80-\ua4cf\uac00-\ud7af\uf900-\ufaff\uff00-\uffef]/.test(c) ? 2 : 1), 0);

// The header: a floating Liquid Glass capsule. Desktop shows the section links and a small language
// menu; phones get the "Get the app" pill (the smart /download/ link) and a menu. Both menus are
// <details>, so they work without JavaScript, and the languages are plain links.
const GLOBE = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.8 3.6 5.8 3.6 9s-1.1 6.2-3.6 9c-2.5-2.8-3.6-5.8-3.6-9S9.5 5.8 12 3z"/></svg>';
// `langs`: the language menu only appears in the guides, where pages exist in other languages. The
// landing, legal and support pages are English only, so a menu there would jump to a different page.
function siteHeader(lang, alts = [], langs = true) {
  const langLinks = Object.keys(ui).map((l) => { const a = alts.find(([x]) => x === l); return `<a href="${a ? a[1] : urlOf(l, 'home', '')}" hreflang="${HREFLANG[l] || l}" lang="${HREFLANG[l] || l}"${l === lang ? ' aria-current="true"' : ''}>${esc(ui[l].language_name)}</a>`; }).join('');
  // The header shows the app; the guide library sits behind one link (its sections are in the footer).
  const navLinks = `<a href="${urlOf(lang, 'home', '')}">${esc(t(lang, 'guides_nav'))}</a>`;
  return `      <a class="skip-link" href="#main">${esc(t(lang, 'skip'))}</a>
      <header class="site-header" data-cta="header">
        <div class="nav-shell glass">
          <a class="brand" href="${homeUrl(lang)}">
            <img class="brand-logo" src="/speaking-coach-logo.svg" alt="" width="32" height="32">
            <span>Speaking Coach</span>
          </a>
          <nav class="nav-links" aria-label="${esc(t(lang, 'main_nav'))}">${navLinks}</nav>
          <div class="nav-end">
            ${langs ? `<details class="lang-menu">
              <summary aria-label="${esc(t(lang, 'language'))}: ${esc(ui[lang].language_name)}">${GLOBE}<span>${lang.toUpperCase()}</span></summary>
              <div class="lang-list glass">${langLinks}</div>
            </details>` : ''}
            <a class="get-app${labelWidth(t(lang, 'get_app')) > 11 ? ' is-long' : ''}" href="/download/" data-store="download">${esc(t(lang, 'get_app'))}</a>
            <details class="menu">
              <summary><span class="visually-hidden">${esc(t(lang, 'menu'))}</span><span class="menu-icon" aria-hidden="true"></span></summary>
              <div class="menu-panel glass">
                <div class="menu-links">${navLinks}<a href="/download/" data-store="download">${esc(t(lang, 'get_app'))}</a></div>
                ${langs ? `<p class="menu-label">${GLOBE}${esc(t(lang, 'language'))}</p>
                <div class="menu-langs">${langLinks}</div>` : ''}
              </div>
            </details>
          </div>
        </div>
      </header>`;
}

function siteFooter(lang) {
  const about = [['pages', 'about'], ['pages', 'how-we-review'], ['pages', 'chatgpt']].map(([s, slug]) => byKey.get(`${lang}|${s}|${slug}`) || byKey.get(`en|${s}|${slug}`)).filter(Boolean).map((q) => `<li><a href="${q.url}">${esc(q.meta.nav_label || q.meta.title)}</a></li>`).join('');
  const practice = ['interview-questions', 'interview-questions-by-role', 'speeches', 'presentations', 'small-talk', 'guides', 'tools'].filter((s) => allUrls.has(urlOf(lang, s, ''))).map((s) => `<li><a href="${urlOf(lang, s, '')}">${esc(t(lang, `sections.${s}.nav`))}</a></li>`).join('');
  const apps = LEGAL_APPS.filter(([dir]) => dir !== 'speakingcoach').map(([dir, name]) => `<li><a href="/${dir}/">${esc(name)}</a></li>`).join('');
  return `      <footer class="site-footer">
        <div class="footer-inner">
          <a class="brand" href="${homeUrl(lang)}"><img class="brand-logo" src="/speaking-coach-logo.svg" alt="" width="32" height="32" loading="lazy"><span>Speaking Coach</span></a>
          <nav class="footer-cols" id="legal" aria-label="Footer">
            <div class="footer-col"><h2>${esc(t(lang, 'footer_practice'))}</h2><ul>${practice}</ul></div>
            <div class="footer-col"><h2>Speaking Coach</h2><ul>${about}<li><a href="/download/" data-store="download">${esc(t(lang, 'get_app'))}</a></li><li><a href="/speakingcoach/">${esc(t(lang, 'privacy_terms'))}</a></li><li><a href="/support.html">${esc(t(lang, 'support'))}</a></li></ul></div>
            <div class="footer-col"><h2>${esc(t(lang, 'footer_apps'))}</h2><ul>${apps}</ul></div>
          </nav>
          <div class="footer-bottom">
            <p>© 2026 Sodhera Intelligence Private Limited</p>
            <p><a href="/#legal">Legal documents</a><a href="/sitemap.xml">Sitemap</a></p>
          </div>
        </div>
      </footer>`;
}

// Shared <head> pieces: one stylesheet, the brand font (preloaded, shown only if it arrives in time:
// font-display optional, so it never shifts the layout), icons and the share card.
const FONT_PRELOAD = `<link rel="preload" href="${BASE}/assets/fonts/dm-sans.woff2" as="font" type="font/woff2" crossorigin>`;
function shareTags({ title, description, url, image = OG_IMAGE, large = true }) {
  return `<meta property="og:title" content="${esc(title)}">
    <meta property="og:description" content="${esc(description)}">
    <meta property="og:url" content="${ORIGIN}${url}">
    <meta property="og:image" content="${ORIGIN}${image}">${large ? `
    <meta property="og:image:width" content="1200">
    <meta property="og:image:height" content="630">
    <meta property="og:image:alt" content="Speaking Coach: Know what to say. Say it confidently.">` : ''}
    <meta property="og:site_name" content="Speaking Coach">
    <meta name="twitter:card" content="${large ? 'summary_large_image' : 'summary'}">`;
}
const HEAD_COMMON = `<meta name="theme-color" content="#F5F8FB">
    <link rel="icon" href="/speaking-coach-logo.svg" type="image/svg+xml">
    <link rel="icon" href="/speaking-coach-logo.png" type="image/png">
    <link rel="apple-touch-icon" href="/apple-touch-icon.png">
    <link rel="alternate" type="application/atom+xml" title="Speaking Coach: new and updated guides" href="${BASE}/feed.xml">
    ${FONT_PRELOAD}
    <link rel="stylesheet" href="${BASE}/assets/sc.css">`;

function layout(p, { title, description, main, jsonld, lang }) {
  const alts = alternates(p);
  const altLinks = alts.length > 1 ? alts.map(([l, u]) => `<link rel="alternate" hreflang="${HREFLANG[l] || l}" href="${ORIGIN}${u}">`).join('\n    ') + (alts.find(([l]) => l === 'en') ? `\n    <link rel="alternate" hreflang="x-default" href="${ORIGIN}${alts.find(([l]) => l === 'en')[1]}">` : '') : '';
  return `<!doctype html>
<html lang="${HREFLANG[lang] || lang}"${RTL.has(lang) ? ' dir="rtl"' : ''}>
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${esc(title)}</title>
    <meta name="description" content="${esc(description)}">
    <meta name="robots" content="index, follow, max-snippet:-1, max-image-preview:large">
    <link rel="canonical" href="${ORIGIN}${p.url}">
    ${altLinks}
    <meta property="og:type" content="${p.hub || p.section === 'home' ? 'website' : 'article'}">
    ${shareTags({ title, description, url: p.url })}
    <meta name="apple-itunes-app" content="app-id=6767124039">
    ${HEAD_COMMON}
    ${p.mdUrl ? `<link rel="alternate" type="text/markdown" href="${p.mdUrl}">` : ''}
    <script type="application/ld+json">${JSON.stringify(jsonld).replace(/</g, '\\u003c')}</script>
    <script src="${BASE}/assets/track.js" data-key="${POSTHOG_KEY}" data-section="${esc(p.section || 'hub')}" data-slug="${esc(p.slug || (p.hub ? 'hub' : 'home'))}" data-lang="${lang}" defer></script>
  </head>
  <body class="sc">
    <div class="site-shell">
${siteHeader(lang, alts)}
      <main class="sc-main" id="main">
${main}
      </main>
${siteFooter(lang)}
    </div>
  </body>
</html>
`;
}

function crumbs(p, lang) {
  const list = [[t(lang, 'home_crumb'), urlOf(lang, 'home', '')]];
  if (p.section !== 'home' && p.section !== 'pages') {
    list.push([t(lang, `sections.${p.section}.nav`), urlOf(lang, p.section, '')]);
  }
  if (!p.hub && p.section !== 'home') list.push([p.meta.breadcrumb || p.meta.title, p.url]);
  return list;
}

function crumbHtml(list) {
  return `<nav class="crumbs" aria-label="Breadcrumb">${list.map(([n, u], i) => (i === list.length - 1 ? `<span aria-current="page">${esc(n)}</span>` : `<a href="${u}">${esc(n)}</a>`)).join('<span class="sep">›</span>')}</nav>`;
}

// The download box. 'top' is one slim line under the answer (or the tool); 'end' is the sky card after
// the article and its questions. Few words on both: the article does the talking.
function ctaCard(p, lang, place = 'top') {
  const links = storeLinks(p, lang, place);
  const stores = (size) => `${storeButton('app_store', links.appStore, t(lang, 'cta.app_store'), size)}${storeButton('google_play', links.play, t(lang, 'cta.google_play'), size)}`;
  if (place === 'top') {
    return `<aside class="cta-strip" aria-label="${esc(t(lang, 'cta.heading'))}" data-cta="top">
          <p>${rods('rods-s')}<span>${esc(p.meta.practice_heading || t(lang, 'cta.heading'))}</span></p>
          <div class="cta-strip-stores">${stores(' data-size="s"')}</div>
        </aside>`;
  }
  return `<aside class="cta cta-end" aria-label="${esc(t(lang, 'cta.heading'))}" data-cta="${place}">
          <h2>${esc(t(lang, 'cta.heading'))}</h2>
          <div class="cta-actions">${stores('')}</div>
          <p class="cta-alt"><a href="${esc(links.chatgpt)}" rel="noopener" data-store="chatgpt">${esc(t(lang, 'cta.chatgpt'))} →</a>${lang === 'en' ? '' : ` <span>${esc(t(lang, 'cta.chatgpt_english_only'))}</span>`}</p>
        </aside>`;
}

// The free AI voice review (English pages only): the reader answers this page's question out loud
// and gets pace, fillers, pauses and quoted feedback from the review server. `review.js` does the work.
const REVIEW_MODE = { 'interview-questions': 'interview', 'interview-questions-by-role': 'interview', interviews: 'interview', speeches: 'speech', presentations: 'speech', 'small-talk': 'smalltalk' };
function reviewSetup(p) {
  const mode = p.meta.review_mode || REVIEW_MODE[p.section];
  if (!mode || p.lang !== 'en' || p.hub) return null;
  if (p.meta.review_question) return { mode, question: p.meta.review_question };
  const title = p.meta.title || '';
  // Titles are sometimes Title Case ("How Was Your Weekend?"); say the question in sentence case.
  const sentence = (x) => x.split(' ').map((w, i) => (i === 0 || w === 'I' || /^[A-Z0-9]{2,}/.test(w) ? w : w.toLowerCase())).join(' ');
  const asked = title.includes('?') ? sentence(title.slice(0, title.indexOf('?') + 1).trim()) : '';
  // "tell-me-about-a-time-you-failed" -> "Tell me about a time you failed."
  const fromSlug = (() => { const x = p.slug.replace(/-/g, ' '); return x.charAt(0).toUpperCase() + x.slice(1) + (/^(what|why|how|are|do|does|is|have|where|who|can|would|will|which|did|when)\b/.test(x) ? '?' : '.'); })();
  const name = (p.meta.breadcrumb || title).replace(/\?$/, '');
  const lower = name.charAt(0).toLowerCase() + name.slice(1);
  const question = {
    'interview-questions': asked || fromSlug,
    'interview-questions-by-role': (p.meta.questions || [])[0] || `Tell me about yourself and why you want to work as a ${lower}.`,
    interviews: 'Tell me about yourself.',
    speeches: `Give the opening of your ${lower}.`,
    presentations: `Give the first minute of your ${lower}.`,
    'small-talk': asked && asked.length <= 60 ? `Someone asks you: “${asked}” Answer and keep the conversation going.` : `The moment: ${lower}. Start the conversation the way you would, and keep it going for a minute.`,
  }[p.section] || 'Tell me about yourself.';
  return { mode, question: question.slice(0, 600) };
}

function reviewHtml(p, lang) {
  const setup = reviewSetup(p);
  if (!setup) return '';
  const links = storeLinks(p, lang, 'review');
  const cfg = { ...setup, slug: p.slug };
  const followUp = { interview: 'an AI interviewer asks the follow-up questions', speech: 'an AI audience listens and asks questions afterwards', smalltalk: 'an AI partner talks back, so you can keep a real conversation going' }[setup.mode];
  return `<section class="review" data-review aria-labelledby="review-${esc(p.slug)}">
          <script type="application/json" class="review-config">${JSON.stringify(cfg).replace(/</g, '\\u003c')}</script>
          <p class="cta-kicker">${rods('rods-s')}Free · no account</p>
          <h${p.reviewLevel || 2} id="review-${esc(p.slug)}">${esc(p.reviewHeading || 'Say your answer out loud and get feedback')}</h${p.reviewLevel || 2}>
          <div class="review-body"><noscript><p>Turn on JavaScript to record your answer.</p></noscript></div>
          <div class="review-upsell" data-cta="review" hidden>
            <p><strong>That was one answer.</strong> In the Speaking Coach app, ${followUp}, then you retry the moment and see what changed. Practise any interview, speech or conversation, in 20 languages.</p>
            <div class="row">
              ${storeButton('app_store', links.appStore, t(lang, 'cta.app_store'))}
              ${storeButton('google_play', links.play, t(lang, 'cta.google_play'))}
            </div>
          </div>
        </section>
        <script src="${BASE}/assets/review.js" defer></script>`;
}

function toolHtml(p, lang) {
  const tool = p.meta.tool;
  const cfg = {
    tool, mode: p.meta.tool_mode || '', lang, speechLang: SPEECH_LANG[lang],
    fillers: (p.meta.fillers || t(lang, 'fillers') || []),
    prompts: p.meta.tool_prompts || [],
    // The speech length calculator can open on a page's own number (tool_minutes: 5).
    minutes: Number(p.meta.tool_minutes) || undefined, words: Number(p.meta.tool_words) || undefined,
    strings: ui[lang].tool || uiEn.tool,
  };
  if (tool === 'role-questions') cfg.rolesUrl = `${BASE}/assets/roles-${lang}.json`;
  return `<section class="tool" data-tool="${esc(tool)}" aria-label="${esc(p.meta.title)}">
          <script type="application/json" class="tool-config">${JSON.stringify(cfg).replace(/</g, '\\u003c')}</script>
          <noscript><p>${esc(t(lang, 'tool.noscript'))}</p></noscript>
        </section>
        <script src="${BASE}/assets/tools.js" defer></script>`;
}

const ORG = { '@type': 'Organization', '@id': `${ORIGIN}/#sodhera`, name: 'Sodhera Intelligence', legalName: 'Sodhera Intelligence Private Limited', url: 'https://www.sodhera.com' };
const APP = { '@type': 'MobileApplication', '@id': `${ORIGIN}${BASE}/#app`, name: 'Speaking Coach', operatingSystem: 'iOS, Android', applicationCategory: 'EducationalApplication', publisher: { '@id': ORG['@id'] }, installUrl: APP_STORE, sameAs: [APP_STORE, PLAY], image: `${ORIGIN}/speaking-coach-logo.png` };

function fmtDate(d, lang) {
  try { return new Intl.DateTimeFormat(HREFLANG[lang] || lang, { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' }).format(new Date(d + 'T00:00:00Z')); } catch { return d; }
}

function renderPage(p) {
  const lang = p.lang;
  const ctx = { links: [], headings: [], faqHeadings: [t(lang, 'faq_heading'), 'FAQ', 'Frequently asked questions'] };
  if (p.section !== 'home' && p.section !== 'pages') {
    ctx.terms = glossaryTerms.get(lang);
    ctx.autoLinks = 0;
    // Never link a term to the page itself, or to a page this one already links to.
    ctx.linked = new Set([p.url, ...(p.meta.related || []), ...[...p.body.matchAll(/\]\((\/speaking-coach\/[^)#\s]*)/g)].map((m) => m[1])]);
  }
  const { html: bodyHtml, faq } = renderMarkdown(p.body, ctx);
  p.faq = faq;
  p.links = ctx.links;
  const answerHtml = inline(p.meta.answer || '', ctx);
  const isContent = p.section !== 'home';
  const words = wordCount(p.body + ' ' + (p.meta.answer || ''), lang);
  const min = { glossary: 150, pages: 250, home: 150, tools: 250 }[p.section] ?? 450;
  if (words < min) warn(p.file, `only ${words} words (min ${min})`);
  if (isContent && p.section !== 'pages' && (faq.length < 3 || faq.length > 8)) warn(p.file, `${faq.length} FAQ questions (want 4–6)`);
  for (const q of faq) if (!q.text.join(' ').trim()) err(p.file, `FAQ "${q.q}" has no answer`);
  const related = (p.meta.related || []).map((u) => {
    const target = pages.find((q) => q.url === u) || hubs.find((h) => h.url === u);
    if (!target) { warn(p.file, `related link ${u} does not exist yet (skipped)`); return null; }
    return target;
  }).filter(Boolean);
  const taken = new Set([p.url, ...related.map((r) => r.url)]);
  const more = [];
  if (isContent && p.section !== 'pages') {
    for (const [s, n] of [[p.section, 8], ...(CROSS[p.section] || [])]) {
      const picks = pickLinks(p, s, n, taken);
      if (!picks.length) continue;
      for (const q of picks) taken.add(q.url);
      more.push(`<section class="more-links"><h2>${esc(t(lang, `sections.${s}.nav`))}</h2><ul>${picks.map((q) => `<li><a href="${q.url}">${esc(q.meta.title)}</a></li>`).join('')}</ul><a class="more" href="${urlOf(lang, s, '')}">${esc(t(lang, 'see_all'))} (${bySection.get(`${lang}|${s}`).length}) →</a></section>`);
    }
  }
  const sources = (p.meta.sources || []).map((s) => { const [title, url] = s.split(/\s+\|\s+/); if (!/^https?:\/\//.test(url || '')) err(p.file, `source needs "Title | URL": ${s}`); return { title, url }; });
  const list = crumbs(p, lang);
  const byline = `${esc(t(lang, 'byline'))} · <time datetime="${esc(p.meta.updated)}">${esc(t(lang, 'updated'))} ${esc(fmtDate(p.meta.updated, lang))}</time>`;
  const homeExtra = p.section === 'home' ? homeSections(lang) : '';
  const tool = p.meta.tool ? toolHtml(p, lang) : '';
  const main = `        <article class="page${p.meta.tool ? ' has-tool' : ''}">
          ${p.section === 'home' ? '' : crumbHtml(list)}
          <header class="page-head">
            ${p.meta.eyebrow ? `<p class="eyebrow">${esc(p.meta.eyebrow)}</p>` : ''}
            <h1>${esc(p.meta.title)}</h1>
            <p class="byline">${byline}</p>
          </header>
          <div class="answer">${answerHtml.split(/\n\n/).map((x) => `<p>${x}</p>`).join('')}</div>
          ${p.section === 'home' ? homeExtra : ''}
          ${reviewHtml(p, lang)}${tool}
          ${ctaCard(p, lang)}
          <div class="prose">
${bodyHtml}
          </div>
          ${faq.length ? `<section class="faq"><h2>${esc(t(lang, 'faq_heading'))}</h2>${faq.map((q) => `<details><summary>${esc(q.q)}</summary>${q.html.join('')}</details>`).join('')}</section>` : ''}
          ${isContent && p.section !== 'pages' ? ctaCard(p, lang, 'end') : ''}
          ${related.length ? `<section class="related"><h2>${esc(t(lang, 'related'))}</h2><ul class="link-list">${related.map((r) => `<li><a href="${r.url}">${esc(r.hub ? t(lang, `sections.${r.section}.title`) : r.meta.title)}</a></li>`).join('')}</ul></section>` : ''}
          ${more.join('\n          ')}
          ${sources.length ? `<section class="sources"><h2>${esc(t(lang, 'sources'))}</h2><ol>${sources.map((s) => `<li><a href="${esc(s.url)}" rel="noopener" target="_blank">${esc(s.title)}</a></li>`).join('')}</ol></section>` : ''}
        </article>`;
  const graph = [ORG, APP,
    { '@type': 'BreadcrumbList', itemListElement: list.map(([n, u], i) => ({ '@type': 'ListItem', position: i + 1, name: n, item: ORIGIN + u })) },
  ];
  if (isContent) graph.push({ '@type': 'Article', headline: p.meta.title, description: p.meta.description, image: `${ORIGIN}/speaking-coach-logo.png`, inLanguage: HREFLANG[lang] || lang, dateModified: p.meta.updated, datePublished: p.meta.published || p.meta.updated, author: { '@id': ORG['@id'] }, publisher: { '@id': ORG['@id'] }, mainEntityOfPage: ORIGIN + p.url, about: { '@id': APP['@id'] } });
  if (faq.length) graph.push({ '@type': 'FAQPage', mainEntity: faq.map((q) => ({ '@type': 'Question', name: q.q, acceptedAnswer: { '@type': 'Answer', text: plain(q.text.join(' ')) } })) });
  if (p.section === 'glossary') graph.push({ '@type': 'DefinedTerm', '@id': `${ORIGIN}${p.url}#term`, name: p.meta.breadcrumb || p.meta.title, description: plain(p.meta.answer || ''), url: ORIGIN + p.url, inDefinedTermSet: ORIGIN + urlOf(lang, 'glossary', '') });
  if (p.meta.tool) graph.push({ '@type': 'WebApplication', name: p.meta.breadcrumb || p.meta.title, url: ORIGIN + p.url, description: p.meta.description, applicationCategory: 'UtilitiesApplication', operatingSystem: 'Any', browserRequirements: 'Requires JavaScript', isAccessibleForFree: true, inLanguage: HREFLANG[lang] || lang, offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' }, publisher: { '@id': ORG['@id'] } });
  const title = p.section === 'home' ? p.meta.title : `${p.meta.title} | Speaking Coach`;
  return layout(p, { title, description: p.meta.description, main, jsonld: { '@context': 'https://schema.org', '@graph': graph }, lang });
}

function homeSections(lang) {
  return `<section class="hub-grid">${SECTIONS.filter((s) => s !== 'pages').map((s) => hubs.find((h) => h.lang === lang && h.section === s)).filter(Boolean).map((h) => `
            <div class="hub-card">
              <h2><a href="${h.url}">${esc(t(lang, `sections.${h.section}.nav`))}</a></h2>
              <ul>${h.members.slice(0, 4).map((m) => `<li><a href="${m.url}">${esc(m.meta.breadcrumb || m.meta.title)}</a></li>`).join('')}</ul>
              <a class="more" href="${h.url}">${esc(t(lang, 'see_all'))} (${h.members.length}) →</a>
            </div>`).join('')}
          </section>`;
}

function renderHub(h) {
  const lang = h.lang;
  const list = crumbs(h, lang);
  const members = [...h.members].sort((a, b) => (Number(a.meta.order) || 999) - (Number(b.meta.order) || 999) || a.meta.title.localeCompare(b.meta.title, lang));
  const title = t(lang, `sections.${h.section}.title`);
  const intro = t(lang, `sections.${h.section}.intro`);
  const main = `        <article class="page hub">
          ${crumbHtml(list)}
          <header class="page-head"><h1>${esc(title)}</h1><p class="lede">${esc(intro)}</p></header>
          <ul class="link-list cols">${members.map((m) => `<li><a href="${m.url}">${esc(m.meta.title)}</a></li>`).join('')}</ul>
          ${ctaCard({ meta: {} }, lang, 'end')}
        </article>`;
  const graph = [ORG, APP,
    { '@type': 'BreadcrumbList', itemListElement: list.map(([n, u], i) => ({ '@type': 'ListItem', position: i + 1, name: n, item: ORIGIN + u })) },
    { '@type': 'CollectionPage', name: title, description: intro, inLanguage: HREFLANG[lang] || lang, url: ORIGIN + h.url, hasPart: members.map((m) => ({ '@type': 'WebPage', name: m.meta.title, url: ORIGIN + m.url })) }];
  return layout(h, { title: `${title} | Speaking Coach`, description: intro, main, jsonld: { '@context': 'https://schema.org', '@graph': graph }, lang });
}

function markdownCopy(p) {
  return `# ${p.meta.title}\n\n${plain(p.meta.answer || '')}\n\n${t(p.lang, 'byline')}. ${t(p.lang, 'updated')} ${p.meta.updated}. Source: ${ORIGIN}${p.url}\n\n${p.body.trim()}\n\n---\nSpeaking Coach on the App Store: ${APP_STORE}\nSpeaking Coach on Google Play: ${PLAY}\n`;
}



// ---------- the rest of orecci.com ----------
// The home page, the 404 page and every app's legal pages live in _src/static/<path>.html: a JSON
// header (title, description, app, document tabs, note) and the page's own content, kept word for
// word. They get the same header, footer and styles as the Speaking Coach pages, and the same page
// counter unless the header says "track": false. My Circle's and Good in Bed's policies promise that their pages don't count.
const STATIC = path.join(SRC, 'static');
const MONTHS = 'january february march april may june july august september october november december'.split(' ');
let staticPages = [];
function readStatic() {
  const list = [];
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else if (e.name.endsWith('.html')) list.push(f); } };
  if (fs.existsSync(STATIC)) walk(STATIC);
  return list.sort().map((f) => {
    const raw = fs.readFileSync(f, 'utf8');
    const m = /^<!--static\n([\s\S]*?)\n-->\n/.exec(raw);
    if (!m) { err(f, 'missing <!--static {…} --> header'); return null; }
    const meta = JSON.parse(m[1]);
    const rel = path.relative(STATIC, f).replace(/\\/g, '/');
    const url = '/' + rel.replace(/(^|\/)index\.html$/, '$1');
    // "Last updated September 5, 2026" / "5 September 2026" in the page's note → sitemap date.
    const d = /(\d{1,2})\s+([a-z]+)\s+(\d{4})|([a-z]+)\s+(\d{1,2}),?\s+(\d{4})/i.exec(meta.footer_note || '');
    let lastmod = meta.updated || '';
    if (!lastmod && d) { const [day, mon, yr] = d[1] ? [d[1], d[2], d[3]] : [d[5], d[4], d[6]]; const mi = MONTHS.indexOf(mon.toLowerCase()); if (mi >= 0) lastmod = `${yr}-${String(mi + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`; }
    return { rel, url, meta, lastmod, body: raw.slice(m[0].length) };
  }).filter(Boolean);
}

function renderStatic(sp) {
  const { meta, url, rel } = sp;
  const dir = rel.includes('/') ? rel.split('/')[0] : '';
  // The root's own legal pages (privacy-policy.html…) belong to Speaking Coach, whose hub is /speakingcoach/.
  const appDir = dir || (meta.app === 'root' || rel === '404.html' ? '' : 'speakingcoach');
  const app = LEGAL_APPS.find(([d]) => d === appDir);
  const abs = (h) => new URL(h, ORIGIN + url).pathname;
  const isHub = app && url === `/${appDir}/`;
  const tabs = (meta.tabs || []).map(([h, label]) => [abs(h), label]);
  const current = tabs.find(([h]) => h === url);
  const crumbs = app ? [['Home', '/'], ['Legal documents', '/#legal'], [app[1], `/${appDir}/`], ...(isHub ? [] : [[current ? current[1] : meta.title.split(/\s[|—-]\s/)[0], url]])] : [];
  // Pages without their own logo (VerseBlock's exported documents) use their app hub's.
  const hub = staticPages.find((q) => q.url === `/${appDir}/`);
  const logo = meta.logo && !/app_logo_rounded/.test(meta.logo) ? abs(meta.logo) : hub?.meta.logo ? new URL(hub.meta.logo, ORIGIN + hub.url).pathname : (appDir === 'speakingcoach' ? '/speaking-coach-logo.svg' : '');
  const legalBar = app ? `      <div class="legal-bar">
        <div class="legal-bar-inner">
          ${crumbHtml(crumbs)}
          <div class="legal-app">${logo ? `<img src="${esc(logo)}" alt="" width="32" height="32">` : ''}<strong>${esc(app[1])}</strong></div>
          ${tabs.length ? `<nav class="legal-tabs" aria-label="${esc(app[1])} documents">${tabs.map(([h, label]) => `<a href="${esc(h)}"${h === url ? ' aria-current="page"' : ''}>${esc(label)}</a>`).join('')}</nav>` : ''}
        </div>
      </div>\n` : '';
  const note = meta.footer_note && !/^Sodhera Intelligence Private Limited$/.test(meta.footer_note) ? `<p class="doc-note">${esc(meta.footer_note)}</p>` : '';
  const graph = meta.jsonld && meta.jsonld.length ? null : {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'WebPage', '@id': ORIGIN + url, url: ORIGIN + url, name: meta.title, description: meta.description, inLanguage: 'en', isPartOf: { '@type': 'WebSite', '@id': `${ORIGIN}/#website`, url: `${ORIGIN}/`, name: 'Speaking Coach' }, publisher: ORG, ...(sp.lastmod ? { dateModified: sp.lastmod } : {}) },
      ...(crumbs.length ? [{ '@type': 'BreadcrumbList', itemListElement: crumbs.map(([n, u], i) => ({ '@type': 'ListItem', position: i + 1, name: n, item: ORIGIN + u.replace('#legal', '') })) }] : []),
    ],
  };
  const ld = graph ? `<script type="application/ld+json">${JSON.stringify(graph).replace(/</g, '\\u003c')}</script>` : meta.jsonld.map((j) => `<script type="application/ld+json">${j}</script>`).join('\n    ');
  const robots = meta.noindex ? 'noindex, nofollow' : 'index, follow, max-snippet:-1, max-image-preview:large';
  // Speaking Coach's own pages share the large card; other apps' documents keep their own logo.
  const ownApp = !appDir || appDir === 'speakingcoach';
  const share = shareTags({ title: meta.title, description: meta.description, url, ...(ownApp ? {} : { image: logo && !logo.endsWith('.svg') ? logo : '/speaking-coach-logo.png', large: false }) });
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${esc(meta.title)}</title>
    <meta name="description" content="${esc(meta.description)}">
    <meta name="robots" content="${robots}">
    ${rel === '404.html' ? '' : `<link rel="canonical" href="${ORIGIN}${url}">`}
    <meta property="og:type" content="website">
    ${share}
    ${HEAD_COMMON}
    ${ld}
    ${meta.styles || ''}
    ${meta.track === false ? '' : `<script src="${BASE}/assets/track.js" data-key="${POSTHOG_KEY}" data-section="${meta.app === 'root' ? 'root' : rel === '404.html' ? '404' : 'legal'}" data-slug="${esc(rel.replace(/\.html$/, ''))}" data-lang="en" defer></script>`}
  </head>
  <body class="sc${meta.body_class ? ' ' + esc(meta.body_class) : ''}${app ? ' legal' : ''}">
    <div class="site-shell">
${siteHeader('en', [], false)}
${legalBar}      <main class="sc-main${meta.main_class ? ' ' + esc(meta.main_class) : ''}" id="main">
${expandMacros(sp.body.trimEnd())}
        ${note}
      </main>
${siteFooter('en')}
    </div>
  </body>
</html>
`;
}

// Small helpers static pages can use, written {{name args}}: {{rods cls}}, {{wave bars seed gap cls}},
// {{store app_store|google_play place}} (store links tagged like the home page's, campaign root-<place>),
// {{review mode | question | heading}} (the free voice review box, English).
function expandMacros(body) {
  return body.replace(/\{\{(\w+)\s*([^}]*)\}\}/g, (all, name, args) => {
    const a = args.trim().split(/\s+/).filter(Boolean);
    if (name === 'rods') return rods(a[0] || '');
    if (name === 'char') return character(a[0], a[1]);
    if (name === 'wave') return wave(Number(a[0]) || 24, Number(a[1]) || 1, { gap: a[2] === undefined ? -1 : Number(a[2]), cls: a[3] || '' });
    if (name === 'store') {
      const links = storeLinks({ section: 'root', slug: 'root' }, 'en', a[1] || 'top');
      return a[0] === 'google_play' ? storeButton('google_play', links.play, 'Get it on Google Play') : storeButton('app_store', links.appStore, 'Download on the App Store');
    }
    if (name === 'review') {
      const [mode, question, heading] = args.split('|').map((x) => x.trim());
      return reviewHtml({ lang: 'en', section: 'root', slug: 'home', reviewHeading: heading, reviewLevel: 3, meta: { review_mode: mode, review_question: question } }, 'en');
    }
    err('_src/static', `unknown macro ${all}`);
    return all;
  });
}

// ---------- the waveform motif ----------
// A row of rounded bars shaped like a short spoken phrase (syllables, breaths, one longer pause when
// `gap` is set). Deterministic, so the build output doesn't change between runs. Animated in CSS only.
function wave(n, seed = 1, { gap = -1, cls = '' } = {}) {
  let s = seed * 9301 + 49297;
  const rnd = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
  const bars = [];
  for (let i = 0; i < n; i++) {
    if (gap >= 0 && i >= gap && i < gap + 4) { bars.push('<i class="rest"></i>'); continue; }
    const env = Math.abs(Math.sin((i + seed) * 0.55)) * 0.65 + 0.35;
    const h = Math.max(0.14, Math.min(1, env * (0.35 + rnd() * 0.75)));
    bars.push(`<i style="--h:${h.toFixed(2)};--d:${(rnd() * 1.2).toFixed(2)}s"></i>`);
  }
  return `<span class="wave${cls ? ' ' + cls : ''}" aria-hidden="true">${bars.join('')}</span>`;
}

// The voice rods: seven coral Liquid Glass rods in a symmetric waveform, as the app draws them wherever
// it listens. They swell on beats travelling outward from the middle (CSS, off under reduced motion).
function rods(cls = '') {
  return `<span class="rods${cls ? ' ' + cls : ''}" aria-hidden="true">${[0.42, 0.66, 0.86, 1, 0.86, 0.66, 0.42].map((h, i) => `<i style="--h:${h};--i:${Math.abs(i - 3)}"></i>`).join('')}</span>`;
}

// A talking character from the app's cast (_src/assets/cast/<name>-<mood>.webp). Only the mouth moves
// while they talk: a drawn open mouth in the art's style (dark red, navy outline) sits on the resting
// face and opens and closes on a calm rhythm. Their reaction is a soft crossfade to the "impressed"
// smile. The mouths were found on each neutral frame (300×404): [top y, left x, right x].
// `load`: "first" for the hero's front face (the largest thing on screen), "lazy" below the fold.
const MOUTH = { manager: [228, 141, 158], mia: [228, 141, 158], jess: [228, 141, 158], dev: [232, 140, 159], okafor: [232, 140, 160] };
function character(name, load = '') {
  const has = (m) => fs.existsSync(path.join(SRC, 'assets', 'cast', `${name}-${m}.webp`));
  if (!has('neutral') || !has('impressed') || !MOUTH[name]) { err('_src/assets/cast', `no frames or mouth for ${name}`); return ''; }
  const lazy = load === 'lazy' ? ' loading="lazy"' : '';
  const img = (m) => `<img src="${BASE}/assets/cast/${name}-${m}.webp" alt="" width="300" height="404" decoding="async"${lazy}${m === 'neutral' ? (load === 'first' ? ' fetchpriority="high"' : '') : ' fetchpriority="low"'}>`;
  const [y, x0, x1] = MOUTH[name];
  const w = (x1 - x0) * 1.5, cx = (x0 + x1) / 2, pct = (v, of) => `${(v / of * 100).toFixed(2)}%`;
  const mouth = `<span class="mouth" style="left:${pct(cx - w / 2, 300)};top:${pct(y - 1, 404)};width:${pct(w, 300)}"><svg viewBox="0 0 20 14"><path d="M1.2 1.6C6 .6 14 .6 18.8 1.6 18 8.8 14.6 12.8 10 12.8S2 8.8 1.2 1.6Z" fill="#7E2433" stroke="#1B2452" stroke-width="1.3" stroke-linejoin="round"/><path d="M5.6 10.4c2.5-2 6.3-2 8.8 0-1.2 1.5-2.8 2.2-4.4 2.2s-3.2-.7-4.4-2.2Z" fill="#D9606F"/></svg></span>`;
  return `<span class="char" aria-hidden="true">${img('neutral')}<span class="ph ph-talk">${mouth}</span><span class="ph ph-react">${img('impressed')}</span></span>`;
}

// ---------- the landing page, in every app language ----------
// One template, strings in _src/landing/<lang>.json (English at /, the others at /<lang>/). It shows the
// app only: no trial, no free review, no guide lists (the guides sit behind the header's Guides link).
const LANDING_DIR = path.join(SRC, 'landing');
const landingEn = JSON.parse(fs.readFileSync(path.join(LANDING_DIR, 'en.json'), 'utf8'));
const LANDING_LANGS = LANGS.filter((l) => fs.existsSync(path.join(LANDING_DIR, `${l}.json`)));
const landingUrl = (lang) => (lang === 'en' ? '/' : `/${lang}/`);
const homeUrl = (lang) => (LANDING_LANGS.includes(lang) ? landingUrl(lang) : urlOf(lang, 'home', ''));
function landingStrings(lang) {
  const own = lang === 'en' ? {} : JSON.parse(fs.readFileSync(path.join(LANDING_DIR, `${lang}.json`), 'utf8'));
  for (const k of Object.keys(landingEn)) if (!(k in own) && lang !== 'en') warn(`_src/landing/${lang}.json`, `missing ${k} (falls back to English)`);
  return { ...landingEn, ...own };
}
// Text with the one tag translators may use: <mark> around the words a partner quotes back.
const rich = (s) => esc(s).replace(/&lt;(\/?)mark&gt;/g, '<$1mark>');
const ICON_X = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';
const ICON_BULB = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.6 10.8c.6.5 1 1.2 1 2V17h5.2v-1.2c0-.8.4-1.5 1-2A6 6 0 0 0 12 3z"/></svg>';
const ICON_RETRY = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v4h4"/></svg>';

// The three practice screens (home page hero and /download): each partner talks on a loop, listens
// while it's your turn, smiles, and follows up on what you said.
function heroPhones(L) {
  const caps = (a, b) => `<div class="caps"><p class="cap cap-1">${esc(a)}</p><p class="cap cap-turn"><small>${esc(L.your_turn)}</small>${rods()}</p><p class="cap cap-2">${esc(b)}</p></div>`;
  return `<div class="hero-visual" role="img" aria-label="${esc(L.hero_label)}">
              <div class="phone side left" style="--delay:-3.4s;--sky:#56B2D2;--floor:#6FBF8A">
                <div class="phone-screen">
                  <div class="ps-scene">${character('mia')}</div>
                  <div class="ps-body"><p class="ps-who">${rods('rods-s')}${esc(L.who_new)}</p>${caps(L.new_1, L.new_2)}</div>
                </div>
              </div>
              <div class="phone side right" style="--delay:-6.8s;--sky:#E8B548;--floor:#56B2D2">
                <div class="phone-screen">
                  <div class="ps-scene">${character('okafor')}</div>
                  <div class="ps-body"><p class="ps-who">${rods('rods-s')}${esc(L.who_manager)}</p>${caps(L.manager_1, L.manager_2)}</div>
                </div>
              </div>
              <div class="phone front" style="--sky:#FF5A5F;--floor:#3EB8AE">
                <div class="phone-screen">
                  <div class="ps-scene">
                    <div class="ps-top"><span class="ps-x glass">${ICON_X}</span><span>${esc(L.time_left)}</span><span class="ps-x"></span></div>
                    ${character('manager', 'first')}
                  </div>
                  <div class="ps-body"><p class="ps-who">${rods('rods-s')}${esc(L.who_hiring)}</p>${caps(L.hiring_1, L.hiring_2)}<span class="ps-pill">${ICON_BULB}${esc(L.help_me)}</span></div>
                </div>
              </div>
            </div>`;
}

function landingStores(lang, place) {
  const links = storeLinks({ section: 'root', slug: 'root' }, lang, place);
  const label = (k, en) => (lang === 'en' ? en : t(lang, k));
  return `${storeButton('app_store', links.appStore, label('cta.app_store', 'Download on the App Store'))}
                ${storeButton('google_play', links.play, label('cta.google_play', 'Get it on Google Play'))}`;
}

function landingMain(lang, L) {
  const moments = [
    ['interview', L.tab_interview, L.who_hiring, 'manager', '--sky:#FF5A5F;--floor:#3EB8AE', L.m_interview],
    ['presentation', L.tab_presentation, L.who_audience, 'dev', '--sky:#E8B548;--floor:#2B68A6;--sunc:#FFF6DC', L.m_presentation],
    ['toast', L.tab_toast, L.who_guest, 'jess', '--sky:#56B2D2;--floor:#6FBF8A;--sunc:#E8B548', L.m_toast],
    ['raise', L.tab_raise, L.who_manager, 'okafor', '--sky:#2B68A6;--floor:#56B2D2;--sunc:#E8B548', L.m_raise],
    ['smalltalk', L.tab_smalltalk, L.who_new, 'mia', '--sky:#D1466E;--floor:#E8B548', L.m_smalltalk],
  ];
  const bubble = (b) => { const i = b.indexOf('|'); const who = b.slice(0, i) === 'you' ? 'you' : 'them'; return `<p class="bubble ${who}">${rich(b.slice(i + 1))}</p>`; };
  return `        <section class="home-hero on-sky" aria-labelledby="hero-title">
          <div class="hero-sun" aria-hidden="true"></div>
          <div class="hero-water water" aria-hidden="true"></div>
          <div class="wrap">
            <div class="hero-copy">
              <h1 id="hero-title">${esc(L.h1_a)} <span>${esc(L.h1_b)}</span></h1>
              <p class="hero-lede">${esc(L.lede)}</p>
              <div class="hero-actions" data-cta="top">
                ${landingStores(lang, 'top')}
              </div>
            </div>
            ${heroPhones(L)}
          </div>
        </section>

        <section class="section moments" id="moments" aria-labelledby="moments-title">
          <div class="wrap">
            <div class="section-head" data-reveal>
              <h2 class="section-title" id="moments-title">${esc(L.moments_title)}</h2>
              <p class="section-lede">${esc(L.moments_lede)}</p>
            </div>
            <div class="moment-picker" data-reveal>
              ${moments.map(([id], i) => `<input class="visually-hidden" type="radio" name="moment" id="m-${id}"${i ? '' : ' checked'}>`).join('\n              ')}
              <div class="seg glass">
                ${moments.map(([id, tab]) => `<label for="m-${id}">${esc(tab)}</label>`).join('\n                ')}
              </div>
              <div class="moment-panels">
                ${moments.map(([id, , who, ch, style, lines]) => `<div class="moment-panel p-${id}">
                  <div class="scene" style="${style}" aria-hidden="true"><span class="who glass">${rods('rods-s')}${esc(who)}</span>${character(ch, 'lazy')}</div>
                  <div class="convo">${(lines || []).map(bubble).join('')}</div>
                </div>`).join('\n                ')}
              </div>
            </div>
          </div>
        </section>

        <section class="section feedback" id="feedback" aria-labelledby="feedback-title">
          <div class="wrap center">
            <div class="section-head" data-reveal>
              <h2 class="section-title" id="feedback-title">${esc(L.feedback_title)}</h2>
              <p class="section-lede">${esc(L.feedback_lede)}</p>
            </div>
            <div class="report" data-reveal>
              <div class="report-stats">
                <div><b>148</b><span>${esc(L.wpm)}</span></div>
                <div><b>3</b><span>${esc(L.fillers)}</span></div>
                <div><b>1</b><span>${esc(L.pause)}</span></div>
              </div>
              <div class="report-tip">
                <p><span>${esc(L.you_said)}</span>${esc(L.said_quote)}</p>
                <p class="better"><span>${esc(L.try)}</span>${esc(L.try_quote)}</p>
              </div>
              <span class="report-retry">${ICON_RETRY}${esc(L.retry)}</span>
            </div>
          </div>
        </section>

        <section class="section features" aria-labelledby="features-title">
          <div class="wrap">
            <h2 class="section-title center" id="features-title" data-reveal>${esc(L.little_title)}</h2>
            <ul class="feature-cards">
              <li data-reveal>
                <div class="fc-vis" style="--sky:#56B2D2" aria-hidden="true"><span class="fc-pill glass">${rods('rods-s')}${esc(L.help_me)}</span></div>
                <h3>${esc(L.f1_title)}</h3>
                <p>${esc(L.f1_text)}</p>
              </li>
              <li data-reveal>
                <div class="fc-vis" style="--sky:#E8B548" aria-hidden="true"><span class="fc-pill solid">${ICON_RETRY}${esc(L.f2_pill)}</span></div>
                <h3>${esc(L.f2_title)}</h3>
                <p>${esc(L.f2_text)}</p>
              </li>
              <li data-reveal>
                <div class="fc-vis langs-vis" style="--sky:#2B68A6" aria-hidden="true"><span lang="es">Hola</span><span lang="ja">こんにちは</span><span lang="fr">Bonjour</span><span lang="hi">नमस्ते</span><span lang="ar">مرحبا</span><span lang="de">Hallo</span></div>
                <h3>${esc(L.f3_title)}</h3>
                <p>${esc(L.f3_text)}</p>
              </li>
            </ul>
          </div>
        </section>

        <section class="final on-sky" aria-labelledby="final-title">
          <div class="wrap" data-reveal>
            <img class="brand-mark" src="/speaking-coach-logo.svg" alt="" width="72" height="72" loading="lazy">
            <h2 id="final-title">${esc(L.final_title)}</h2>
            <div class="hero-actions" data-cta="end">
                ${landingStores(lang, 'end')}
            </div>
          </div>
        </section>
        <script>
          // Scroll reveals: on only with motion allowed and IntersectionObserver present; content is visible without it.
          (function () {
            if (!('IntersectionObserver' in window) || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
            var els = document.querySelectorAll('[data-reveal]');
            var io = new IntersectionObserver(function (entries) { entries.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }); }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
            els.forEach(function (el) { var r = el.getBoundingClientRect(); if (r.top < innerHeight) el.classList.add('in'); io.observe(el); });
            document.documentElement.classList.add('reveal-on');
          })();
        </script>`;
}

function renderLanding(lang) {
  const L = landingStrings(lang);
  const url = landingUrl(lang);
  const title = L.title;
  const description = lang === 'en' ? L.description : L.description_app;
  const alts = LANDING_LANGS.map((l) => [l, landingUrl(l)]);
  const altLinks = alts.map(([l, u]) => `<link rel="alternate" hreflang="${HREFLANG[l] || l}" href="${ORIGIN}${u}">`).join('\n    ') + `\n    <link rel="alternate" hreflang="x-default" href="${ORIGIN}/">`;
  const jsonld = { '@context': 'https://schema.org', '@graph': [
    { '@type': 'WebSite', '@id': `${ORIGIN}/#website`, url: `${ORIGIN}/`, name: 'Speaking Coach', publisher: { '@id': ORG['@id'] } },
    { ...ORG, logo: `${ORIGIN}/speaking-coach-logo.png` },
    { ...APP, url: ORIGIN + url, description: L.description_app, downloadUrl: [APP_STORE, PLAY], inLanguage: LANGS.map((l) => HREFLANG[l] || l) },
    { '@type': 'WebPage', '@id': ORIGIN + url, url: ORIGIN + url, name: title, description, inLanguage: HREFLANG[lang] || lang, isPartOf: { '@id': `${ORIGIN}/#website` }, about: { '@id': APP['@id'] } },
  ] };
  return `<!doctype html>
<html lang="${HREFLANG[lang] || lang}"${RTL.has(lang) ? ' dir="rtl"' : ''}>
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${esc(title)}</title>
    <meta name="description" content="${esc(description)}">
    <meta name="robots" content="index, follow, max-snippet:-1, max-image-preview:large">
    <link rel="canonical" href="${ORIGIN}${url}">
    ${altLinks}
    <meta property="og:type" content="website">
    ${shareTags({ title, description, url })}
    <meta name="apple-itunes-app" content="app-id=6767124039">
    ${HEAD_COMMON}
    <script type="application/ld+json">${JSON.stringify(jsonld).replace(/</g, '\\u003c')}</script>
    <script src="${BASE}/assets/track.js" data-key="${POSTHOG_KEY}" data-section="root" data-slug="home" data-lang="${lang}" defer></script>
  </head>
  <body class="sc home">
    <div class="site-shell">
${siteHeader(lang, alts)}
      <main class="sc-main" id="main">
${landingMain(lang, L)}
      </main>
${siteFooter(lang)}
    </div>
  </body>
</html>
`;
}

// ---------- the smart download page ----------
function downloadPage() {
  const L = landingEn;
  const url = '/download/';
  const title = 'Get Speaking Coach for iPhone and Android';
  const description = 'Know what to say. Say it confidently. Practice interviews, speeches and hard conversations out loud with an AI partner, on iPhone and Android.';
  const ogTitle = 'Speaking Coach: Know what to say. Say it confidently.';
  const botRe = BOT_WORDS.join('|');
  // Runs before anything else on the page, so a phone is on its way to the store before a pixel is drawn.
  const redirect = `(function(){var q=location.search,u=navigator.userAgent||'',n=navigator;function g(k){var m=new RegExp('[?&]'+k+'(?:=([^&#]*))?(?=&|#|$)','i').exec(q);return m?(m[1]||'').toLowerCase():null}if(g('stay')!==null)return;var o=g('os');if(o!=='ios'&&o!=='android'){if(/${botRe}/i.test(u))return;o=/${UA_IOS}/.test(u)||((n.platform==='MacIntel'||/Macintosh/.test(u))&&n.maxTouchPoints>1)?'ios':/${UA_ANDROID}/i.test(u)?'android':''}if(o)location.replace(o==='ios'?${JSON.stringify(DOWNLOAD.appStore)}:${JSON.stringify(DOWNLOAD.play)})})();`;
  const jsonld = { '@context': 'https://schema.org', '@graph': [ORG, { ...APP, url: ORIGIN + url, downloadUrl: [DOWNLOAD.appStore, PLAY], installUrl: DOWNLOAD.appStore, availableOnDevice: 'iPhone, iPad, Android', inLanguage: LANGS.map((l) => HREFLANG[l] || l) },
    { '@type': 'WebPage', '@id': ORIGIN + url, url: ORIGIN + url, name: title, description, inLanguage: 'en', isPartOf: { '@type': 'WebSite', '@id': `${ORIGIN}/#website`, url: `${ORIGIN}/`, name: 'Speaking Coach' }, about: { '@id': APP['@id'] }, dateModified: DOWNLOAD.updated }] };
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <script>${redirect}</script>
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
    <title>${esc(title)}</title>
    <meta name="description" content="${esc(description)}">
    <meta name="robots" content="index, follow, max-image-preview:large">
    <link rel="canonical" href="${ORIGIN}${url}">
    <meta name="theme-color" content="#2B68A6">
    <meta property="og:type" content="website">
    <meta property="og:site_name" content="Speaking Coach">
    <meta property="og:title" content="${esc(ogTitle)}">
    <meta property="og:description" content="${esc(description)}">
    <meta property="og:url" content="${ORIGIN}${url}">
    <meta property="og:image" content="${ORIGIN}${OG_IMAGE}">
    <meta property="og:image:width" content="1200">
    <meta property="og:image:height" content="630">
    <meta property="og:image:alt" content="Speaking Coach: Know what to say. Say it confidently.">
    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:title" content="${esc(ogTitle)}">
    <meta name="twitter:description" content="${esc(description)}">
    <meta name="twitter:image" content="${ORIGIN}${OG_IMAGE}">
    <link rel="icon" href="/speaking-coach-logo.svg" type="image/svg+xml">
    <link rel="icon" href="/speaking-coach-logo.png" type="image/png">
    <link rel="apple-touch-icon" href="/apple-touch-icon.png">
    ${FONT_PRELOAD}
    <link rel="stylesheet" href="${BASE}/assets/sc.css">
    <style>${DOWNLOAD_CSS}</style>
    <script type="application/ld+json">${JSON.stringify(jsonld).replace(/</g, '\\u003c')}</script>
  </head>
  <body class="sc home dl-page">
    <main class="dl" id="main">
      <section class="home-hero on-sky dl-hero" aria-labelledby="dl-title">
        <div class="hero-sun" aria-hidden="true"></div>
        <div class="hero-water water" aria-hidden="true"></div>
        <div class="wrap">
          <div class="hero-copy">
            <a class="dl-brand glass" href="/"><img src="/speaking-coach-logo.svg" alt="" width="30" height="30"><span>Speaking Coach</span></a>
            <h1 id="dl-title">${esc(L.h1_a)} <span>${esc(L.h1_b)}</span></h1>
            <p class="hero-lede">${esc(L.lede)}</p>
            <div class="hero-actions" data-cta="download">
              ${storeButton('app_store', DOWNLOAD.appStore, 'Download on the App Store')}
              ${storeButton('google_play', DOWNLOAD.play, 'Get it on Google Play')}
            </div>
            <div class="dl-qr"><img src="${BASE}/assets/download-qr.svg" alt="QR code for www.orecci.com/download" width="96" height="96" loading="lazy"><p>${esc(L.scan)}</p></div>
          </div>
          ${heroPhones(L)}
        </div>
        <nav class="dl-foot" aria-label="More"><a href="/">orecci.com</a><a href="/speakingcoach/">Privacy and terms</a><a href="/support.html">Support</a></nav>
      </section>
    </main>
    <script src="${BASE}/assets/track.js" data-key="${POSTHOG_KEY}" data-section="download" data-slug="download" data-lang="en" defer></script>
  </body>
</html>
`;
}

// The download page carries its own styles (no stylesheet request in front of it). Same tokens as sc.css.
const DOWNLOAD_CSS = `
.dl-page .site-footer{display:none}
.dl-hero{min-height:100vh;min-height:100svh;padding-top:max(20px,env(safe-area-inset-top));padding-bottom:84px}
.dl-brand{display:inline-flex;align-items:center;gap:9px;min-height:46px;margin-bottom:28px;padding:0 16px 0 8px;border-radius:999px;color:var(--navy);font-weight:700;font-size:16px;letter-spacing:-.01em;text-decoration:none}
.dl-brand img{border-radius:8px}
.dl-qr{display:none}
.dl-foot{position:absolute;z-index:3;left:0;right:0;bottom:max(14px,env(safe-area-inset-bottom));display:flex;flex-wrap:wrap;justify-content:center;gap:0 22px;font-size:14px}
.dl-foot a{display:inline-flex;align-items:center;min-height:44px;color:var(--navy);font-weight:600}
@media (max-width:959px){.dl-hero .hero-copy{text-align:center}.dl-hero .hero-lede{margin-inline:auto}.dl-hero .hero-actions{justify-content:center}}
@media (min-width:960px){.dl-hero{display:flex;align-items:center;padding-top:40px;padding-bottom:110px}.dl-hero>.wrap{width:min(var(--wrap),100% - 40px)}
.dl-qr{display:flex;align-items:center;gap:16px;margin-top:30px;max-width:330px}
.dl-qr img{flex:none;border-radius:14px;background:#fff;padding:7px;box-shadow:var(--hard)}
.dl-qr p{margin:0;color:rgba(255,255,255,.92);font-size:14.5px;line-height:1.4}}
`.trim();

// ---------- My Circle's invites ----------
// /my-circle/@theo_ok is Theo's own page, made by api/my-circle/person.mjs (see _src/my-circle/README.md).
// Some apps send the @ as %40. iPhones only take Apple's file, which lets such a link open the app, as JSON.
const MY_CIRCLE_INVITES = {
  rewrites: ['@', '%40'].map((at) => ({ source: `/my-circle/${at}:username/`, destination: '/api/my-circle/person?username=:username' })),
  headers: [{ source: '/.well-known/apple-app-site-association', headers: [{ key: 'Content-Type', value: 'application/json' }] }],
};

// ---------- GymBlock's invites ----------
// /gymblock/with/7KD4QX is what a friend's link opens on a phone without GymBlock: one page for every code,
// gymblock/with/index.html, kept in the gymblock repository (web/, with its notes).
const GYMBLOCK_INVITES = [{ source: '/gymblock/with/:code([A-Za-z0-9]{6})/', destination: '/gymblock/with/index.html' }];

// ---------- build ----------
function main() {
  for (const p of pages) p.mdUrl = `${p.url}index.md`;
  const outputs = new Map();
  for (const p of pages) { outputs.set(p.url, renderPage(p)); }
  for (const h of hubs) outputs.set(h.url, renderHub(h));
  // link check (after rendering, links collected)
  for (const p of pages) for (const l of p.links || []) {
    const clean = l.split('#')[0];
    if (clean.startsWith(BASE) && !allUrls.has(clean.endsWith('/') ? clean : clean + '/')) warn(p.file, `link to unwritten page ${l} (shown as text)`);
  }
  const missingHome = Object.keys(ui).filter((l) => !byKey.get(`${l}|home|`));
  for (const l of missingHome) err(`${l}`, 'missing home.md');

  // Roles data for the role-questions tool: from interview-questions-by-role pages' "questions" frontmatter.
  const roles = {};
  for (const p of pages.filter((q) => q.section === 'interview-questions-by-role')) {
    (roles[p.lang] ||= []).push({ role: p.meta.breadcrumb || p.meta.title, url: p.url, questions: p.meta.questions || [] });
    if (!(p.meta.questions || []).length) warn(p.file, 'no questions: list for the role tool');
  }

  const stats = { pages: pages.length, hubs: hubs.length, byLang: Object.fromEntries(Object.keys(ui).map((l) => [l, pages.filter((p) => p.lang === l).length])) };
  for (const w of warnings) console.warn('warn  ' + w);
  for (const e of errors) console.error('ERROR ' + e);
  console.log(JSON.stringify(stats));
  console.log(`${errors.length} errors, ${warnings.length} warnings`);
  if (errors.length) process.exitCode = 1;
  if (CHECK_ONLY || (errors.length && !FORCE)) return;

  fs.rmSync(OUT, { recursive: true, force: true });
  const write = (rel, data) => { const f = path.join(ROOT, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, data); };
  for (const [url, html] of outputs) write(`${url}index.html`, html);
  for (const p of pages) write(`${p.url}index.md`, markdownCopy(p));
  fs.cpSync(path.join(SRC, 'assets'), path.join(OUT, 'assets'), { recursive: true });
  for (const [l, r] of Object.entries(roles)) write(`${BASE}/assets/roles-${l}.json`, JSON.stringify(r.sort((a, b) => a.role.localeCompare(b.role, l))));

  const statics = staticPages = readStatic();
  for (const sp of statics) write(sp.rel, renderStatic(sp));
  write('download/index.html', downloadPage());
  for (const l of LANDING_LANGS) write(`${landingUrl(l).slice(1)}index.html`, renderLanding(l));
  // sitemap: every Speaking Coach page plus the rest of the site (not noindex pages or the 404 page).
  const entries = [
    ...pages.map((p) => ({ loc: p.url, lastmod: p.meta.updated, alts: alternates(p) })),
    ...hubs.map((h) => ({ loc: h.url, lastmod: h.members.map((m) => m.meta.updated).sort().pop(), alts: alternates(h) })),
    ...statics.filter((sp) => !sp.meta.noindex && sp.rel !== '404.html').map((sp) => ({ loc: sp.url, lastmod: sp.url === '/' ? new Date().toISOString().slice(0, 10) : sp.lastmod })),
    { loc: '/download/', lastmod: DOWNLOAD.updated },
    ...LANDING_LANGS.map((l) => ({ loc: landingUrl(l), lastmod: new Date().toISOString().slice(0, 10), alts: LANDING_LANGS.map((x) => [x, landingUrl(x)]) })),
  ];
  const sm = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${entries.map((e) => `  <url><loc>${ORIGIN}${e.loc}</loc>${e.lastmod ? `<lastmod>${e.lastmod}</lastmod>` : ''}${(e.alts || []).length > 1 ? e.alts.map(([l, u]) => `<xhtml:link rel="alternate" hreflang="${HREFLANG[l] || l}" href="${ORIGIN}${u}"/>`).join('') : ''}</url>`).join('\n')}\n</urlset>\n`;
  write('sitemap.xml', sm);
  // Redirects for removed or merged pages: _src/redirects.json = [{ "from": "/speaking-coach/...", "to": "/speaking-coach/..." }].
  const redirectsFile = path.join(SRC, 'redirects.json');
  const redirects = fs.existsSync(redirectsFile) ? JSON.parse(fs.readFileSync(redirectsFile, 'utf8')) : [];
  for (const r of redirects) {
    if (allUrls.has(r.from)) console.error(`ERROR redirect from ${r.from} but that page still exists`);
    if (!allUrls.has(r.to) && !fs.existsSync(path.join(SRC, 'static', r.to.endsWith('/') ? `${r.to}index.html` : r.to))) console.error(`ERROR redirect to ${r.to} which does not exist`);
  }
  // trailingSlash: /speaking-coach/x answers with a permanent redirect to /speaking-coach/x/, so each
  // page has one address (files with an extension are untouched).
  // Then the smart download link's store redirects (see DOWNLOAD). Vercel adds the trailing slash first,
  // so /download answers at /download/.
  write('vercel.json', JSON.stringify({ trailingSlash: true, redirects: [...redirects.map((r) => ({ source: r.from, destination: r.to, statusCode: 301 })), ...downloadRedirects()], ...MY_CIRCLE_INVITES, rewrites: [...MY_CIRCLE_INVITES.rewrites, ...GYMBLOCK_INVITES] }, null, 2) + '\n');
  write('robots.txt', `User-agent: *\nAllow: /\n\nSitemap: ${ORIGIN}/sitemap.xml\n`);

  const en = pages.filter((p) => p.lang === 'en');
  const recent = [...en].sort((a, b) => (b.meta.updated || '').localeCompare(a.meta.updated || '') || a.url.localeCompare(b.url)).slice(0, 100);
  write(`${BASE}/feed.xml`, `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>Speaking Coach: new and updated guides</title>
  <link href="${ORIGIN}${BASE}/feed.xml" rel="self"/>
  <link href="${ORIGIN}${BASE}/"/>
  <id>${ORIGIN}${BASE}/</id>
  <updated>${recent[0].meta.updated}T00:00:00Z</updated>
  <author><name>Speaking Coach team at Sodhera Intelligence</name></author>
${recent.map((p) => `  <entry><title>${esc(p.meta.title)}</title><link href="${ORIGIN}${p.url}"/><id>${ORIGIN}${p.url}</id><updated>${p.meta.updated}T00:00:00Z</updated>${p.meta.published ? `<published>${p.meta.published}T00:00:00Z</published>` : ''}<summary>${esc(p.meta.description)}</summary></entry>`).join('\n')}
</feed>
`);
  const llmsSections = SECTIONS.map((s) => { const m = en.filter((p) => p.section === s); if (!m.length) return ''; return `\n## ${t('en', `sections.${s}.title`)}\n\n${m.map((p) => `- [${p.meta.title}](${ORIGIN}${p.url}index.md): ${p.meta.description}`).join('\n')}\n`; }).join('');
  const others = Object.keys(ui).filter((l) => l !== 'en').map((l) => `- [${ui[l].language_name}](${ORIGIN}${urlOf(l, 'home', '')}): ${pages.filter((p) => p.lang === l).length} pages`).join('\n');
  write('llms.txt', `# Speaking Coach\n\n> ${t('en', 'one_line')}\n\nSpeaking Coach is an iPhone and Android app by Sodhera Intelligence (${APP_STORE}, ${PLAY}), with a free voice review in ChatGPT and on the English pages below (answer out loud, get pace, fillers, pauses and feedback that quotes your words; no sign-up). These pages answer common questions about interviews, speeches, presentations and conversations. Each page has a Markdown copy at index.md. Recently updated pages: ${ORIGIN}${BASE}/feed.xml\n\nGet the app: ${ORIGIN}/download/ (on a phone it opens the App Store or Google Play; elsewhere it shows both).\n${llmsSections}\n## Other languages\n\n${others}\n\n## Legal documents\n\n${LEGAL_APPS.map(([d, n]) => `- [${n}](${ORIGIN}/${d}/): privacy policy, terms and support`).join('\n')}\n`);
  console.log(`wrote ${outputs.size} HTML pages, ${pages.length} Markdown copies, sitemap (${entries.length} URLs), robots.txt, llms.txt`);
}

main();
