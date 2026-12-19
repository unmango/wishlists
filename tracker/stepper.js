export const FAILED = 'failed';

export const READY = ['ready-for-agent', 'ready-for-human'];

export const STEPS = ['Idea', 'Planned', 'Being built', 'Done', 'Released', 'On its way', 'Ready to use'];

/**
 * @typedef {{ state: 'open' | 'closed', stateReason: string | null, labels: string[] }} Issue
 * @typedef {{ openPr: boolean, closingCommit: string | null, planned?: boolean }} Timeline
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

/** Compares semvers, ignoring a "v" prefix and build metadata. */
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
  // Semver puts a prerelease before its release.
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
  // null: no closing PR. undefined: unknown.
  const commit = !done ? null : known(timeline) ? timeline.closingCommit : undefined;
  const released = commit === null ? false : commit === undefined || !known(release) ? undefined : !!release;
  // Steps 6 and 7 each need only the release, not each other.
  const runs = version =>
    released === false ? false : released && known(version) ? compareVersions(version, release) >= 0 : undefined;

  // undefined marks a step the page couldn't check.
  const reached = [
    true,
    // A ready label removed later still counts.
    issue.labels.some(l => READY.includes(l)) || (known(timeline) && !!timeline.planned),
    issue.state === 'closed' ? false : known(timeline) ? timeline.openPr : undefined,
    // Closed as completed reaches Done, with or without a PR.
    done,
    released,
    runs(pinned),
    runs(live),
  ];
  const stop = dropped ? 'Not doing this' : done && commit === null ? 'Nothing to install' : undefined;

  // Later steps imply earlier ones, so removing a label can't undo progress.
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

// Empty until Gatus has a public host.
const STATUS_PAGE = '';

/** Escapes untrusted text, such as an issue title, for HTML. */
export const escape = text =>
  String(text).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** Sums up a feature's progress in one line, for link previews. */
export function summary({ steps, stop }) {
  if (stop) return stop;
  const at = steps.findIndex(s => s.status === 'current');
  return at < 0 ? 'Can’t check right now' : `${STEPS[at]}, step ${at + 1} of ${STEPS.length}`;
}

/**
 * Renders the page's main content.
 * @param {string} number
 * @param {Lookups & { title?: string | null }} lookups
 */
export function view(number, lookups) {
  const { steps, stop, appDown } = stepper(lookups);
  const statusLink = appDown && STATUS_PAGE ? ` <a href="${STATUS_PAGE}">See the status page.</a>` : '';
  return `<h1>${escape(lookups.title ?? `Feature #${number}`)}</h1>${stop ? `<p class="stop">${stop}</p>` : ''}<ol>${
    steps.map(({ name, status }, i) =>
      `<li class="${status}"${status === 'current' ? ' aria-current="step"' : ''}>
        <span class="dot">${status === 'done' ? '✓' : i + 1}</span>
        <span><strong>${name}</strong>${
        status === 'unknown' ? `<small>Can’t check right now, try again later.${i === 6 ? statusLink : ''}</small>` : ''
      }</span></li>`
    ).join('')
  }</ol><a href="https://github.com/unmango/wishlists/issues/${number}">Details on GitHub</a>`;
}
