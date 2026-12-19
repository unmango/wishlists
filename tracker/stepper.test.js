import { describe, expect, test } from 'bun:test';
import { compareVersions, FAILED, stepper, summary, view } from './stepper.js';

const open = (...labels) => ({ state: 'open', stateReason: null, labels });
const closed = (stateReason = 'completed', ...labels) => ({ state: 'closed', stateReason, labels });
const noPr = { openPr: false, closingCommit: null };
const merged = { openPr: false, closingCommit: 'abc123' };

// One letter per step: d done, c current, n not yet, ? can't check.
const shape = lookups =>
  stepper(lookups).steps.map(s => ({ done: 'd', current: 'c', 'not-yet': 'n', unknown: '?' })[s.status]).join('');

describe('stepper', () => {
  test('an open untriaged issue puts the feature at Idea', () => {
    expect(shape({ issue: open('needs-triage'), timeline: noPr })).toBe('cnnnnnn');
  });

  test('a ready-for-agent label puts the feature at Planned', () => {
    expect(shape({ issue: open('ready-for-agent'), timeline: noPr })).toBe('dcnnnnn');
  });

  test('an open linked PR puts the feature at Being built, labels or not', () => {
    expect(shape({ issue: open('needs-triage'), timeline: { openPr: true, closingCommit: null } })).toBe('ddcnnnn');
  });

  test('a merged closing PR with no release yet puts the feature at Done', () => {
    expect(shape({ issue: closed(), timeline: merged, release: null })).toBe('dddcnnn');
  });

  test('a release the cluster doesn’t pin yet puts the feature at Released', () => {
    expect(shape({ issue: closed(), timeline: merged, release: 'v0.2.0', pinned: '0.1.9', live: '0.1.9' }))
      .toBe('ddddcnn');
  });

  test('a pinned release the app doesn’t run yet puts the feature at On its way', () => {
    expect(shape({ issue: closed(), timeline: merged, release: 'v0.2.0', pinned: 'v0.2.0', live: '0.1.9' }))
      .toBe('dddddcn');
  });

  test('an app that runs the release or newer puts the feature at Ready to use', () => {
    expect(shape({ issue: closed(), timeline: merged, release: 'v0.2.0', pinned: '0.2.1', live: '0.10.0' }))
      .toBe('ddddddc');
  });

  test('a wontfix label stops the stepper with “Not doing this”', () => {
    const result = stepper({ issue: closed('completed', 'wontfix'), timeline: noPr });
    expect(result.stop).toBe('Not doing this');
    expect(shape({ issue: closed('completed', 'wontfix'), timeline: noPr })).toBe('dnnnnnn');
  });

  test('an issue closed as not planned stops the stepper with “Not doing this”', () => {
    expect(stepper({ issue: closed('not_planned', 'ready-for-human'), timeline: merged }).stop).toBe('Not doing this');
    expect(shape({ issue: closed('not_planned', 'ready-for-human'), timeline: merged })).toBe('ddnnnnn');
  });

  test('an issue closed as completed with no PR stops the stepper at Done with “Nothing to install”', () => {
    expect(stepper({ issue: closed(), timeline: noPr }).stop).toBe('Nothing to install');
    expect(shape({ issue: closed(), timeline: noPr })).toBe('dddcnnn');
  });

  test('a reopened issue moves the feature back to where it stands now', () => {
    expect(shape({ issue: open('ready-for-agent'), timeline: merged })).toBe('dcnnnnn');
  });

  test('a ready label removed before any PR leaves the feature at Planned', () => {
    expect(shape({ issue: open('needs-triage'), timeline: { ...noPr, planned: true } })).toBe('dcnnnnn');
  });

  test('a label removed after the PR merged leaves earlier steps done', () => {
    expect(shape({ issue: closed('completed', 'needs-triage'), timeline: merged, release: null })).toBe('dddcnnn');
  });

  describe('a failed lookup', () => {
    const live = { issue: closed(), timeline: merged, release: 'v0.2.0', pinned: '0.2.0', live: '0.2.0' };

    test('of the issue leaves every step unchecked', () => {
      expect(shape({ ...live, issue: FAILED })).toBe('???????');
    });

    test('of the timeline keeps the issue’s steps and leaves the rest unchecked', () => {
      expect(shape({ issue: open('ready-for-agent'), timeline: FAILED })).toBe('dc?nnnn');
      expect(shape({ issue: closed(), timeline: FAILED })).toBe('dddc???');
    });

    test('of the releases leaves steps 5 to 7 unchecked', () => {
      expect(shape({ ...live, release: FAILED, pinned: undefined, live: undefined })).toBe('dddc???');
    });

    test('of the cluster pin leaves only step 6 unchecked when the app confirms step 7', () => {
      expect(shape({ ...live, pinned: FAILED })).toBe('ddddddc');
      expect(shape({ ...live, pinned: FAILED, live: '0.1.0' })).toBe('ddddc?n');
    });

    test('of the app leaves step 7 unchecked and asks for the status page link', () => {
      const result = stepper({ ...live, live: FAILED });
      expect(shape({ ...live, live: FAILED })).toBe('dddddc?');
      expect(result.appDown).toBe(true);
    });
  });
});

describe('compareVersions', () => {
  test('compares numbers, not text, and ignores a v prefix and build metadata', () => {
    expect(compareVersions('v0.10.0', '0.9.1')).toBeGreaterThan(0);
    expect(compareVersions('0.2.0+abc', 'v0.2.0')).toBe(0);
  });

  test('puts a prerelease and a local build before the release', () => {
    expect(compareVersions('0.2.0-alpha.0.3', '0.2.0')).toBeLessThan(0);
    expect(compareVersions('0.0.0', 'v0.1.0')).toBeLessThan(0);
  });
});

describe('summary', () => {
  test('names the current step and how far along it is', () => {
    expect(summary(stepper({ issue: open('ready-for-agent'), timeline: noPr }))).toBe('Planned, step 2 of 7');
  });

  test('names the stop when the feature stopped', () => {
    expect(summary(stepper({ issue: closed('not_planned'), timeline: noPr }))).toBe('Not doing this');
  });
});

describe('view', () => {
  test('escapes the issue title', () => {
    expect(view('1', { title: '<b>&', issue: open(), timeline: noPr })).toContain('<h1>&lt;b&gt;&amp;</h1>');
  });
});
