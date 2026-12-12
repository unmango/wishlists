import { compareVersions, FAILED, stepper } from './stepper.js';

const REPO = 'https://api.github.com/repos/unmango/wishlists';
const PIN = 'https://raw.githubusercontent.com/UnstoppableMango/the-cluster/main/apps/wishlists/oci-repository.yml';
const APP = 'https://wishlists.thecluster.io';
// The public Gatus page. Leave it empty until the maintainer gives Gatus a public host.
const STATUS_PAGE = '';

const get = async (url, as = 'json') => {
  const response = await fetch(url, as === 'json' ? { headers: { Accept: 'application/vnd.github+json' } } : {});
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  return response[as]();
};
// Turns a thrown lookup into FAILED, so one hiccup costs only the steps that need it.
const attempt = promise => promise.catch(() => FAILED);

/** Finds the oldest release whose tag contains the commit. Tags only ever gain commits, so a binary search finds it. */
async function releaseContaining(commit) {
  const tags = (await get(`${REPO}/releases?per_page=100`))
    .map(r => r.tag_name)
    .sort(compareVersions);
  const contains = async tag => {
    const { status } = await get(`${REPO}/compare/${commit}...${tag}?per_page=1`);
    return status === 'ahead' || status === 'identical';
  };
  let lo = 0, hi = tags.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (await contains(tags[mid])) hi = mid;
    else lo = mid + 1;
  }
  return tags[lo] ?? null;
}

async function lookUp(number) {
  const [issue, timeline, pinned, live] = await Promise.all([
    attempt(get(`${REPO}/issues/${number}`)),
    attempt(
      get(`${REPO}/issues/${number}/timeline?per_page=100`).then(events => ({
        openPr: events.some(e =>
          e.event === 'cross-referenced' && e.source?.issue?.pull_request && e.source.issue.state === 'open'
        ),
        closingCommit: events.findLast(e => e.event === 'closed')?.commit_id ?? null,
      })),
    ),
    attempt(get(PIN, 'text').then(yaml => yaml.match(/^\s*tag:\s*["']?([^"'\s]+)/m)?.[1] ?? FAILED)),
    attempt(get(`${APP}/api/version`).then(body => body.version)),
  ]);
  const commit = timeline !== FAILED && issue !== FAILED && issue.state === 'closed' ? timeline.closingCommit : null;
  const release = commit ? await attempt(releaseContaining(commit)) : null;
  return {
    issue: issue === FAILED
      ? FAILED
      : { state: issue.state, stateReason: issue.state_reason, labels: issue.labels.map(l => l.name) },
    title: issue === FAILED ? null : issue.title,
    timeline,
    release,
    pinned,
    live,
  };
}

async function render() {
  const main = document.querySelector('main');
  const number = new URLSearchParams(location.search).get('issue');
  if (!/^\d+$/.test(number ?? '')) {
    main.innerHTML = '<h1>No feature picked</h1><p>Ask the maintainer for a link to a feature.</p>';
    return;
  }

  const lookups = await lookUp(number);
  const { steps, stop, appDown } = stepper(lookups);
  const statusLink = appDown && STATUS_PAGE ? ` <a href="${STATUS_PAGE}">See the status page.</a>` : '';
  // The title is the only text from outside, so the page sets it as text, never as HTML.
  main.innerHTML = `<h1></h1>${stop ? `<p class="stop">${stop}</p>` : ''}<ol>${
    steps.map(({ name, status }, i) =>
      `<li class="${status}"${status === 'current' ? ' aria-current="step"' : ''}>
        <span class="dot">${status === 'done' ? '✓' : i + 1}</span>
        <span><strong>${name}</strong>${
        status === 'unknown' ? `<small>Can’t check right now, try again later.${i === 6 ? statusLink : ''}</small>` : ''
      }</span></li>`
    ).join('')
  }</ol><a href="https://github.com/unmango/wishlists/issues/${number}">Details on GitHub</a>`;
  main.querySelector('h1').textContent = lookups.title ?? `Feature #${number}`;
}

render();
