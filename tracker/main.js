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

const el = (tag, props, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};

async function render() {
  const main = document.querySelector('main');
  const number = new URLSearchParams(location.search).get('issue');
  if (!/^\d+$/.test(number ?? '')) {
    main.replaceChildren(el('h1', {}, 'No feature picked'), el('p', {}, 'Ask the maintainer for a link to a feature.'));
    return;
  }

  const lookups = await lookUp(number);
  const { steps, stop, appDown } = stepper(lookups);
  const details = `https://github.com/unmango/wishlists/issues/${number}`;
  main.replaceChildren(
    el('h1', {}, lookups.title ?? `Feature #${number}`),
    stop ? el('p', { className: 'stop' }, stop) : '',
    el(
      'ol',
      {},
      ...steps.map(({ name, status }, i) =>
        el(
          'li',
          { className: status, ...(status === 'current' && { ariaCurrent: 'step' }) },
          el('span', { className: 'dot' }, status === 'done' ? '✓' : String(i + 1)),
          el(
            'span',
            {},
            el('strong', {}, name),
            status === 'unknown'
              ? el(
                'small',
                {},
                'Can’t check right now, try again later.',
                i === 6 && appDown && STATUS_PAGE ? el('a', { href: STATUS_PAGE }, ' See the status page.') : '',
              )
              : '',
          ),
        )
      ),
    ),
    el('a', { href: details, className: 'details' }, 'Details on GitHub'),
  );
}

render();
