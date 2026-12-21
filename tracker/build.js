// Builds the Pages site: the page itself, plus one page per recent issue whose link preview shows its progress.
// Usage: node tracker/build.js <out dir>
import { execFileSync } from 'node:child_process';
import { cpSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { getAll, lookUp, REPO } from './lookup.js';
import { escape, stepper, summary, view } from './stepper.js';

const SITE = 'https://unmango.github.io/wishlists/';
const CHROME = process.env.CHROME ?? 'google-chrome';
const out = process.argv[2];
const here = import.meta.dirname;

cpSync(here, out, { recursive: true, filter: f => !/(build|\.test)\.js$/.test(f) });
const page = readFileSync(join(here, 'index.html'), 'utf8');
// Any other number still gets the live page, just without a preview.
writeFileSync(join(out, '404.html'), page);

const month = new Date(Date.now() - 30 * 864e5).toISOString();
// `since` filters by last update, so an old issue edited today needs the closed_at check too.
const closed = await getAll(`${REPO}/issues?state=closed&since=${month}&per_page=100`);
const issues = [
  ...await getAll(`${REPO}/issues?state=open&per_page=100`),
  ...closed.filter(i => i.closed_at >= month),
].filter(i => !i.pull_request);

for (const { number } of issues) {
  const lookups = await lookUp(number);
  const main = view(number, lookups);
  const progress = summary(stepper(lookups));
  const meta = (key, value) => `<meta property="og:${key}" content="${escape(value)}" />`;
  const head = [
    meta('title', lookups.title ?? `Feature #${number}`),
    meta('description', progress),
    // A new step gets a new image URL, so chat apps don't show a cached one.
    meta('image', `${SITE}${number}.png?${encodeURIComponent(progress)}`),
    '<meta name="twitter:card" content="summary_large_image" />',
  ].join('\n    ');
  const html = page
    .replace(/<meta property="og:[^]*?(?=\n\s*<style>)/, () => head)
    .replace(/<main>.*<\/main>/, () => `<main>${main}</main>`);
  writeFileSync(join(out, `${number}.html`), html);

  // Without its script, the copy keeps the build's content for the screenshot.
  const card = join(out, `card-${number}.html`);
  writeFileSync(card, html.replace(/<script .*<\/script>/, '').replace('<body>', '<body class="card">'));
  execFileSync(CHROME, [
    '--headless',
    '--no-sandbox',
    '--hide-scrollbars',
    '--window-size=1200,630',
    `--screenshot=${join(out, `${number}.png`)}`,
    pathToFileURL(card).href,
  // Chrome renders issue text, so it gets no token.
  ], { stdio: 'ignore', env: { ...process.env, GITHUB_TOKEN: '' } });
  rmSync(card);
  console.log(`#${number}: ${progress}`);
}
