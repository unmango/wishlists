import { compareVersions, FAILED, READY, stepper } from './stepper.js';

const REPO = 'https://api.github.com/repos/unmango/wishlists';
const PIN = 'https://raw.githubusercontent.com/UnstoppableMango/the-cluster/main/apps/wishlists/oci-repository.yml';
const APP = 'https://wishlists.thecluster.io';
// Empty until Gatus has a public host.
const STATUS_PAGE = '';

const send = async url => {
  // The signal also cuts off a stalled body, so one slow host can't hold up the page.
  const response = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  return response;
};
const get = async (url, as = 'json') => (await send(url))[as]();
/** Reads every page of a GitHub list. */
const getAll = async url => {
  const items = [];
  for (let next = url; next;) {
    const response = await send(next);
    items.push(...await response.json());
    next = response.headers.get('link')?.match(/<([^>]+)>;\s*rel="next"/)?.[1];
  }
  return items;
};
// One failed lookup costs only the steps that need it.
const attempt = promise => promise.catch(() => FAILED);

/** Binary search: a newer tag contains every commit an older one does. */
async function releaseContaining(commit) {
  const tags = (await getAll(`${REPO}/releases?per_page=100`))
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

async function closingCommit(events) {
  const closed = events.findLast(e => e.event === 'closed');
  if (!closed || closed.commit_id) return closed?.commit_id ?? null;
  // GitHub leaves commit_id empty when a PR's closing keyword closes the issue, so take the PR merged just before.
  const at = Date.parse(closed.created_at);
  const pr = events
    .map(e => e.source?.issue?.pull_request)
    .findLast(pr => pr?.merged_at && at - Date.parse(pr.merged_at) >= 0 && at - Date.parse(pr.merged_at) < 60_000);
  return pr ? (await get(pr.url)).merge_commit_sha : null;
}

async function lookUp(number) {
  const [issue, timeline, pinned, live] = await Promise.all([
    attempt(get(`${REPO}/issues/${number}`)),
    attempt(
      getAll(`${REPO}/issues/${number}/timeline?per_page=100`).then(async events => ({
        openPr: events.some(e =>
          e.event === 'cross-referenced' && e.source?.issue?.pull_request && e.source.issue.state === 'open'
        ),
        closingCommit: await closingCommit(events),
        planned: events.some(e => e.event === 'labeled' && READY.includes(e.label?.name)),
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
  // The title is untrusted, so set it as text.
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
