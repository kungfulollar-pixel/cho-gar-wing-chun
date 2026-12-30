/*
  Generates the pages described in pages.txt: extra English pages and the
  language versions (/de/, /fr/, ...). Runs at the start of "npm run build".

  It also adds the parts every page shares for search engines: hreflang links on
  the start page, the language switcher in the footer, image sizes for the logo,
  and the new addresses in sitemap.xml and llms.txt.

  To change a text, edit pages.txt - never the generated files.
  Running this repeatedly is safe.
*/

import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const SITE = 'https://chogarkungfu.com';
const read = (name) => readFileSync(join(root, name), 'utf8').replace(/\r\n/g, '\n');

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function inline(text) {
  return esc(text)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, (m, label, url) => {
      const extra = url.startsWith('http') ? ' target="_blank" rel="noopener"' : '';
      return '<a href="' + url + '" style="color:var(--color-gold-soft);text-decoration:underline;"' + extra + '>' + label + '</a>';
    });
}

/* ---------- parse pages.txt ---------- */

const pages = readFileSync(join(here, 'pages.txt'), 'utf8')
  .replace(/\r\n/g, '\n')
  .split(/^=== /m)
  .slice(1)
  .map((chunk) => {
    const [path, ...rest] = chunk.split('\n');
    const blank = rest.indexOf('');
    const meta = {};
    for (const line of rest.slice(0, blank)) {
      const at = line.indexOf(':');
      meta[line.slice(0, at).trim()] = line.slice(at + 1).trim();
    }
    return { path: path.trim(), meta, body: rest.slice(blank + 1).join('\n').trim() };
  });

const languages = pages.filter((p) => p.meta.lang !== 'en');

const hreflang = [
  ['en', '/'],
  ...languages.map((p) => [p.meta.lang, p.path]),
  ['x-default', '/']
].map(([code, path]) => '  <link rel="alternate" hreflang="' + code + '" href="' + SITE + path + '">').join('\n');

const switcher = '<p class="footer-legal" data-languages><a href="/" hreflang="en" lang="en">English</a>' +
  languages.map((p) => ' · <a href="' + p.path + '" hreflang="' + p.meta.lang + '" lang="' + p.meta.lang + '">' + p.meta.name + '</a>').join('') + '</p>';

/* ---------- render ---------- */

/* Section addresses of the language pages, in the order of their sections. */
const ANCHORS = ['stil', 'lehrer', 'seminare', 'repraesentant', 'fragen'];

function renderBody(page) {
  const blocks = page.body.split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
  const hero = { h1: '', lead: '' };
  const sections = [];
  let section = null;

  for (const block of blocks) {
    if (block.startsWith('# ')) {
      hero.h1 = block.slice(2);
    } else if (block.startsWith('> ')) {
      hero.lead = block.slice(2);
    } else if (block.startsWith('## ')) {
      const [eyebrow, title] = block.slice(3).split(' | ');
      section = { eyebrow, title, parts: [] };
      sections.push(section);
    } else if (block.startsWith('### ')) {
      const [title, ...text] = block.slice(4).split('\n');
      const last = section.parts[section.parts.length - 1];
      const card = { title, text: text.join(' ') };
      if (last && last.type === 'cards') {
        last.items.push(card);
      } else {
        section.parts.push({ type: 'cards', items: [card] });
      }
    } else if (block.startsWith('- ')) {
      section.parts.push({ type: 'list', items: block.split('\n').map((l) => l.slice(2)) });
    } else if (block.startsWith('@ ')) {
      section.parts.push({ type: 'buttons', items: block.split('\n').map((l) => l.slice(2).split(' > ')) });
    } else if (block.startsWith('!! ')) {
      const [file, alt] = block.slice(3).split(' | ');
      section.parts.push({ type: 'image', file, alt });
    } else {
      section.parts.push({ type: 'text', text: block.replace(/\n/g, ' ') });
    }
  }

  const column = 'style="max-width:760px;margin:0 auto 20px;"';
  const part = {
    text: (p) => '      <p ' + column + '>' + inline(p.text) + '</p>',
    list: (p) => '      <ul ' + column + '>\n' + p.items.map((i) => '        <li style="margin-bottom:8px;">' + inline(i) + '</li>').join('\n') + '\n      </ul>',
    image: (p) => '      <img src="' + p.file + '" alt="' + esc(p.alt) + '" width="1600" height="1200" loading="lazy" style="max-width:760px;width:100%;height:auto;margin:0 auto 32px;border-radius:var(--radius);">',
    buttons: (p) => '      <div style="display:flex;flex-wrap:wrap;gap:14px;justify-content:center;margin-top:28px;">\n' +
      p.items.map(([label, url], i) => '        <a href="' + url + '" class="btn ' + (i ? 'btn-outline' : 'btn-primary') + '">' + esc(label) + '</a>').join('\n') + '\n      </div>',
    cards: (p) => '      <div class="grid grid-' + (p.items.length % 3 === 0 ? 3 : 2) + '" style="margin:32px 0 64px;">\n' +
      p.items.map((c) => '        <div class="card">\n          <h3>' + inline(c.title) + '</h3>\n          <p>' + inline(c.text) + '</p>\n        </div>').join('\n') + '\n      </div>'
  };

  return '  <section class="page-hero">\n    <div class="container">\n' +
    '      <span class="breadcrumb">' + esc(page.meta.crumb) + '</span>\n' +
    '      <h1>' + inline(hero.h1) + '</h1>\n      <p>' + inline(hero.lead) + '</p>\n    </div>\n  </section>\n\n' +
    sections.map((s, i) => '  <section' + (page.meta.lang === 'en' ? '' : ' id="' + ANCHORS[i] + '"') + ' class="section' + (i % 2 ? ' section-alt' : '') + '">\n    <div class="container">\n' +
      '      <span class="eyebrow">' + esc(s.eyebrow) + '</span>\n' +
      '      <h2 class="section-title" style="margin-bottom:28px;">' + inline(s.title) + '</h2>\n' +
      s.parts.map((p) => part[p.type](p)).join('\n') + '\n    </div>\n  </section>').join('\n\n');
}

function jsonLd(page) {
  const url = SITE + page.path;
  const graph = [{
    '@type': 'WebPage',
    '@id': url + '#webpage',
    url,
    name: page.meta.title,
    description: page.meta.description,
    inLanguage: page.meta.lang,
    dateModified: page.meta.updated,
    primaryImageOfPage: SITE + '/images/gallery/chi-sau-pavilion-2026.jpg',
    isPartOf: { '@type': 'WebSite', '@id': SITE + '/#website', name: 'Cho Gar Wing Chun', url: SITE + '/' },
    author: { '@type': 'Person', '@id': SITE + '/#nils-ring', name: 'Nils Ring', url: SITE + '/about.html' },
    about: { '@type': 'Thing', name: 'Cho Gar Wing Chun', alternateName: ['Ban Chung Wing Chun', 'Cho Family Wing Chun'] }
  }];
  if (page.meta.lang === 'en') {
    graph.push({
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: SITE + '/' },
        { '@type': 'ListItem', position: 2, name: page.meta.crumb, item: url }
      ]
    });
  }
  return JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }, null, 2).replace(/</g, '\\u003c');
}

function stamp(html) {
  return html.replace(/(href|src)="((?:css|js)\/[^"?]+\.(?:css|js))(?:\?v=[a-f0-9]+)?"/g, (m, attr, path) =>
    attr + '="' + path + '?v=' + createHash('sha1').update(readFileSync(join(root, path))).digest('hex').slice(0, 8) + '"');
}

const between = (html, from, to) => html.slice(html.indexOf(from), html.indexOf(to) + to.length);

/* ---------- language bar at the top of every page ---------- */

/* Drawn as SVG because Windows does not show flag emojis. */
const FLAGS = {
  en: '<path fill="#012169" d="M0 0h60v40H0z"/><path stroke="#fff" stroke-width="8" d="M0 0l60 40M60 0L0 40"/><path stroke="#C8102E" stroke-width="3" d="M0 0l60 40M60 0L0 40"/><path stroke="#fff" stroke-width="13" d="M30 0v40M0 20h60"/><path stroke="#C8102E" stroke-width="8" d="M30 0v40M0 20h60"/>',
  de: '<path d="M0 0h60v14H0z"/><path fill="#D00" d="M0 13h60v14H0z"/><path fill="#FFCE00" d="M0 27h60v13H0z"/>',
  fr: '<path fill="#fff" d="M0 0h60v40H0z"/><path fill="#002395" d="M0 0h20v40H0z"/><path fill="#ED2939" d="M40 0h20v40H40z"/>',
  es: '<path fill="#AA151B" d="M0 0h60v40H0z"/><path fill="#F1BF00" d="M0 10h60v20H0z"/>',
  it: '<path fill="#fff" d="M0 0h60v40H0z"/><path fill="#009246" d="M0 0h20v40H0z"/><path fill="#CE2B37" d="M40 0h20v40H40z"/>'
};

function languageBar(current) {
  const items = [['en', 'English', '/'], ...languages.map((p) => [p.meta.lang, p.meta.name, p.path])];
  return '<style>.lang-bar{background:#080706;border-bottom:1px solid rgba(212,175,55,.15)}.lang-bar .container{display:flex;justify-content:flex-end;gap:6px;padding-top:6px;padding-bottom:6px}' +
    '.lang-bar a{display:flex;align-items:center;gap:7px;padding:5px 9px;border:1px solid transparent;border-radius:6px;font-size:.82rem;line-height:1.2;color:var(--color-text-muted)}' +
    '.lang-bar a:hover,.lang-bar a[aria-current]{color:var(--color-gold-soft);border-color:rgba(212,175,55,.45)}.lang-bar svg{width:24px;height:16px;border-radius:2px;flex:none}.lang-bar b{display:none;font-weight:600}' +
    '@media(max-width:620px){.lang-bar .container{justify-content:center;gap:2px}.lang-bar a{padding:8px}.lang-bar span{display:none}.lang-bar b{display:inline}}</style>\n' +
    '  <div class="lang-bar"><nav class="container" aria-label="Language">' +
    items.map(([code, name, path]) => '<a href="' + path + '" hreflang="' + code + '" lang="' + code + '" aria-label="' + name + '"' + (code === current ? ' aria-current="true"' : '') + '>' +
      '<svg viewBox="0 0 60 40" aria-hidden="true">' + FLAGS[code] + '</svg><span>' + name + '</span><b>' + code.toUpperCase() + '</b></a>').join('') +
    '</nav></div>\n\n  ';
}

/* ---------- shared parts of the existing pages ---------- */

const footerLinks = pages.filter((p) => p.meta.lang === 'en')
  .map((p) => '            <li><a href="' + p.path.slice(1) + '">' + p.meta.crumb + '</a></li>\n').join('');

for (const name of readdirSync(root).filter((n) => n.endsWith('.html') && !n.startsWith('google') && !pages.some((p) => p.path === '/' + n))) {
  const before = read(name);
  let html = before
    .replace(/href="index\.html"/g, 'href="/"')
    .replace(/(<img src="images\/logo-header\.png" alt="Cho Gar Wing Chun" class="logo-mark")>/, '$1 width="44" height="44">');
  if (!html.includes('data-languages')) {
    html = html.replace('<p class="footer-legal">', switcher + '\n        <p class="footer-legal">');
    html = html.replace(/(<h2>Navigation<\/h2>\s*<ul>\n)/, '$1' + footerLinks);
  }
  if (!html.includes('class="lang-bar"')) {
    html = html.replace('<header class="site-header">', () => languageBar('en') + '<header class="site-header">');
  }
  if (name === 'index.html') {
    html = html.replace('<li><a href="/">Home</a></li>', '<li><a href="/" class="active">Home</a></li>');
    if (!html.includes('hreflang="x-default"')) {
      html = html.replace(/(  <link rel="canonical"[^>]*>\n)/, '$1' + hreflang + '\n');
    }
  }
  if (html !== before) {
    writeFileSync(join(root, name), html);
  }
}

/* ---------- write the pages ---------- */

const template = read('training-journeys.html');
const locale = { en: 'en_GB', de: 'de_DE', fr: 'fr_FR', es: 'es_ES', it: 'it_IT' };

for (const page of pages) {
  const { meta, path } = page;
  const english = meta.lang === 'en';
  let header = between(template, '<header', '</header>');
  let footer = between(template, '<footer', '</footer>');

  if (!english) {
    const links = meta.nav.split(' | ').map((item) => item.split(' > '));
    const items = links.map(([label, url]) => '<li><a href="' + url + '">' + esc(label) + '</a></li>').join('\n          ');
    header = header
      .replace('<a href="/" class="logo">', '<a href="' + path + '" class="logo">')
      .replace(/<ul class="nav-links">[\s\S]*?<\/ul>/, '<ul class="nav-links">\n          ' + items + '\n        </ul>');
    footer = '<footer class="site-footer">\n    <div class="container">\n      <div class="footer-inner">\n' +
      '        <div class="footer-col">\n          <h2>Cho Gar Wing Chun</h2>\n          <p>' + esc(meta.footer) + '</p>\n        </div>\n' +
      '        <div class="footer-col">\n          <h2>' + esc(meta.pages) + '</h2>\n          <ul>\n            ' + items + '\n          </ul>\n        </div>\n      </div>\n' +
      '      <div class="footer-bottom">\n        ' + switcher + '\n        <p class="footer-legal"><a href="imprint.html">Imprint</a> · <a href="privacy.html">Privacy Policy</a></p>\n' +
      '        &copy; 2026 Cho Gar Wing Chun\n      </div>\n    </div>\n  </footer>';
  }

  const scripts = template.slice(template.indexOf('</footer>') + '</footer>'.length);
  const url = SITE + path;
  const html = '<!DOCTYPE html>\n<html lang="' + meta.lang + '">\n<head>\n  <meta charset="UTF-8">\n' +
    '  <base href="/">\n' +
    '  <meta name="viewport" content="width=device-width, initial-scale=1.0">\n' +
    '  <title>' + esc(meta.title) + '</title>\n' +
    '  <meta name="description" content="' + esc(meta.description) + '">\n' +
    '  <link rel="canonical" href="' + url + '">\n' +
    (english ? '' : hreflang + '\n') +
    '  <meta property="og:type" content="website">\n  <meta property="og:site_name" content="Cho Gar Wing Chun">\n' +
    '  <meta property="og:title" content="' + esc(meta.title) + '">\n' +
    '  <meta property="og:description" content="' + esc(meta.description) + '">\n' +
    '  <meta property="og:url" content="' + url + '">\n' +
    '  <meta property="og:image" content="' + SITE + '/images/gallery/chi-sau-pavilion-2026.jpg">\n' +
    '  <meta property="og:locale" content="' + locale[meta.lang] + '">\n' +
    '  <meta name="twitter:card" content="summary_large_image">\n' +
    '  <link rel="stylesheet" href="css/fonts.css">\n  <link rel="stylesheet" href="css/style.css">\n' +
    '  <script type="application/ld+json">\n' + jsonLd(page) + '\n  </script>\n</head>\n<body>\n\n  ' + languageBar(meta.lang) +
    header + '\n\n' + renderBody(page) + '\n\n  ' + footer + scripts;

  const file = path.endsWith('/') ? path + 'index.html' : path;
  mkdirSync(dirname(join(root, file)), { recursive: true });
  writeFileSync(join(root, file), stamp(html));
}

/* ---------- sitemap.xml and llms.txt ---------- */

let sitemap = read('sitemap.xml');
for (const page of pages) {
  if (!sitemap.includes('<loc>' + SITE + page.path + '</loc>')) {
    sitemap = sitemap.replace('</urlset>', '  <url><loc>' + SITE + page.path + '</loc><lastmod>' + page.meta.updated + '</lastmod></url>\n</urlset>');
  }
}
writeFileSync(join(root, 'sitemap.xml'), sitemap);

writeFileSync(join(root, 'llms.txt'), '# Cho Gar Wing Chun\n\n' +
  '> Official representation of the Cho Family lineage of Wing Chun (Cho Gar, also Ban Chung Wing Chun) in Germany, led by Sifu Nils Ring. Seminars across Europe in English and German, and an instructor programme for people who want to represent the style in their country.\n\n## Pages\n\n' +
  [['About Sifu Nils Ring', '/about.html'], ['Seminars and application form', '/seminars.html'], ['Training journeys to Asia', '/training-journeys.html'], ['Gallery', '/gallery.html'], ['Contact', '/contact.html']]
    .map(([label, path]) => '- [' + label + '](' + SITE + path + ')').join('\n') + '\n' +
  pages.map((p) => '- [' + p.meta.title + '](' + SITE + p.path + '): ' + p.meta.description).join('\n') + '\n');

console.log('content pages generated: ' + pages.map((p) => p.path).join(' '));
