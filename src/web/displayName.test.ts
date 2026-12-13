import { describe, expect, test } from 'bun:test';
import { displayNameLimit, memberUsingName, parseDisplayName } from './displayName';

const members = [
  { id: 'ada', displayName: 'Ada Example' },
  { id: 'bob', displayName: 'Sam' },
];

describe('memberUsingName', () => {
  test('finds another member with the same name, ignoring case and spaces', () => {
    expect(memberUsingName('  sAM ', members, 'ada')?.id).toBe('bob');
  });

  test('ignores my own name', () => {
    expect(memberUsingName('Ada Example', members, 'ada')).toBeUndefined();
  });

  test('ignores names that only start the same', () => {
    expect(memberUsingName('Samantha', members, 'ada')).toBeUndefined();
  });

  test('ignores a blank name', () => {
    expect(memberUsingName('  ', [{ id: 'bob', displayName: '' }], 'ada')).toBeUndefined();
  });
});

describe('parseDisplayName', () => {
  test('trims the name', () => {
    expect(parseDisplayName('  Auntie A ')).toEqual({ success: true, data: 'Auntie A' });
  });

  test('turns a blank name into null, which clears it', () => {
    expect(parseDisplayName('   ')).toEqual({ success: true, data: null });
  });

  test('rejects a name over the limit', () => {
    expect(parseDisplayName('x'.repeat(displayNameLimit + 1)).success).toBe(false);
  });
});
