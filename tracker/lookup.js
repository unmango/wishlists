import { compareVersions, FAILED, READY } from './stepper.js';

export const REPO = 'https://api.github.com/repos/unmango/wishlists';
const PIN = 'https://raw.githubusercontent.com/UnstoppableMango/the-cluster/main/apps/wishlists/oci-repository.yml';
const APP = 'https://wishlists.thecluster.io';

const send = async url => {
  // The signal also cuts off a stalled body, so one slow host can't hold up the page.
  // The build passes a token so its many lookups stay under GitHub's rate limit.
  const token = url.startsWith(REPO) && globalThis.process?.env.GITHUB_TOKEN;
  const headers = token ? { authorization: `Bearer ${token}` } : {};
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  return response;
};
export const get = async (url, as = 'json') => (await send(url))[as]();
/** Reads every page of a GitHub list. */
export const getAll = async url => {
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

export async function lookUp(number) {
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
