import { describe, expect, test } from 'bun:test';
import { groupGiftLabel, shareSchema, shareTotal } from './shares';

describe('shareSchema', () => {
  test('reads an amount with up to two decimals, and an empty box as a cleared share', () => {
    expect(shareSchema.parse('$1,020.50')).toBe(1020.5);
    expect(shareSchema.parse('  ')).toBeNull();
  });

  test.each(['0', '0.00', '-5', '10.005', 'ten'])('refuses %p', typed => {
    expect(shareSchema.safeParse(typed).success).toBe(false);
  });
});

describe('shareTotal', () => {
  test('adds up the shares gift-givers set', () => {
    const givers = [{ id: 'a', name: 'A', share: 20 }, { id: 'b', name: 'B', share: '15.5' }, { id: 'c', name: 'C' }];
    expect(shareTotal({ groupGiftId: 'g', givers })).toBe(35.5);
  });

  test('has no total until someone sets a share', () => {
    expect(shareTotal({ groupGiftId: 'g', givers: [{ id: 'a', name: 'A', share: null }] })).toBeUndefined();
  });
});

describe('groupGiftLabel', () => {
  const ada = { id: 'a', name: 'Ada Example' };
  const hidden = { id: null, name: null };

  test('names everyone, calling me you', () => {
    expect(groupGiftLabel({ groupGiftId: 'g', givers: [ada, { id: 'b', name: 'Bob Example' }] }, 'b')).toBe('Ada, you');
  });

  test('counts the others when Surprise me hides them', () => {
    expect(groupGiftLabel({ groupGiftId: 'g', givers: [hidden, ada] }, 'a')).toBe('You and 1 other');
    expect(groupGiftLabel({ groupGiftId: 'g', givers: [hidden, hidden, ada] }, 'a')).toBe('You and 2 others');
    expect(groupGiftLabel({ groupGiftId: 'g', givers: [hidden] }, 'a')).toBe('1 gift-giver');
    expect(groupGiftLabel({ groupGiftId: 'g', givers: [hidden, hidden] }, 'a')).toBe('2 gift-givers');
  });
});
