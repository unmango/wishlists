// Works out the rollout tracker's stepper from what the page looked up. No fetching here, so tests can feed it anything.

/** Marks a lookup the page couldn't finish. */
export const FAILED = 'failed';

export const STEPS = ['Idea', 'Planned', 'Being built', 'Done', 'Released', 'On its way', 'Ready to use'];

/**
 * @typedef {{ state: 'open' | 'closed', stateReason: string | null, labels: string[] }} Issue
 * @typedef {{ openPr: boolean, closingCommit: string | null }} Timeline
 * @typedef {{
 *   issue: Issue | FAILED,
 *   timeline?: Timeline | FAILED,
 *   release?: string | null | FAILED,
 *   pinned?: string | FAILED,
 *   live?: string | FAILED,
 * }} Lookups
 * @typedef {'done' | 'current' | 'not-yet' | 'unknown'} Status
 * @typedef {{ steps: { name: string, status: Status }[], stop?: string, appDown?: boolean }} Stepper
 */

/**
 * Compares two versions as semantic versions, with any "v" prefix and build metadata stripped.
 * @returns {number} below 0 when a is older than b, 0 when they match, above 0 when a is newer.
 */
export function compareVersions(a, b) {
  const parse = v => {
    const [core, pre] = v.replace(/^v/, '').split('+')[0].split(/-(.*)/s);
    return { core: core.split('.').map(Number), pre };
  };
  const x = parse(a), y = parse(b);
  for (let i = 0; i < 3; i++) {
    const d = (x.core[i] ?? 0) - (y.core[i] ?? 0);
    if (d) return d;
  }
  // A prerelease sorts before its release.
  if (x.pre === y.pre) return 0;
  if (x.pre === undefined) return 1;
  if (y.pre === undefined) return -1;
  return x.pre.localeCompare(y.pre, 'en', { numeric: true });
}

const known = value => value !== undefined && value !== FAILED;

/**
 * @param {Lookups} lookups
 * @returns {Stepper}
 */
export function stepper({ issue, timeline, release, pinned, live }) {
  if (issue === FAILED) return { steps: STEPS.map(name => ({ name, status: 'unknown' })) };

  const dropped = issue.stateReason === 'not_planned' || issue.labels.includes('wontfix');
  const done = issue.state === 'closed' && !dropped;
  // The merge commit of the closing PR: null when there's none, undefined when the page couldn't check.
  const commit = !done ? null : known(timeline) ? timeline.closingCommit : undefined;
  const released = commit === null ? false : commit === undefined || !known(release) ? undefined : !!release;
  // A later step needs the release, but not the step before it: the live app can confirm step 7 on its own.
  const runs = version =>
    released === false ? false : released && known(version) ? compareVersions(version, release) >= 0 : undefined;

  // Each step is true, false, or undefined when the page couldn't check it.
  const reached = [
    true,
    issue.labels.includes('ready-for-agent') || issue.labels.includes('ready-for-human'),
    issue.state === 'closed' ? false : known(timeline) ? timeline.openPr : undefined,
    // Closing as completed puts the feature at Done at least, with or without a PR.
    done,
    released,
    runs(pinned),
    runs(live),
  ];
  const stop = dropped ? 'Not doing this' : done && commit === null ? 'Nothing to install' : undefined;

  // The furthest step reached marks every earlier step done, so a tidied-up label never moves a feature back.
  const furthest = reached.lastIndexOf(true);
  const status = (i) => {
    if (i < furthest) return 'done';
    if (i === furthest) return dropped ? 'done' : 'current';
    return stop || reached[i] !== undefined ? 'not-yet' : 'unknown';
  };

  const result = { steps: STEPS.map((name, i) => ({ name, status: status(i) })) };
  if (stop) result.stop = stop;
  if (live === FAILED && reached[6] === undefined) result.appDown = true;
  return result;
}
