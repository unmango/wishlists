import { describe, expect, test } from 'bun:test';
import { shareSchema, shareTotal } from './shares';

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
