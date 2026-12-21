import { describe, expect, test } from 'bun:test';
import { buyingNoteSchema, soloCopyNumber } from './buyingNotes';

describe('buyingNoteSchema', () => {
  test('trims a note, and reads an empty box as a cleared note', () => {
    expect(buyingNoteSchema.parse('  The blue one ')).toBe('The blue one');
    expect(buyingNoteSchema.parse('   ')).toBeNull();
  });

  test('refuses a note over 200 characters', () => {
    expect(buyingNoteSchema.safeParse('a'.repeat(200)).success).toBe(true);
    expect(buyingNoteSchema.safeParse('a'.repeat(201)).success).toBe(false);
  });
});

describe('soloCopyNumber', () => {
  const mine = { groupGiftId: null, givers: [{ id: 'ada', name: 'Ada' }] };
  const theirs = { groupGiftId: null, givers: [{ id: 'bob', name: 'Bob' }] };
  const group = { groupGiftId: 'g', givers: [{ id: 'ada', name: 'Ada' }] };

  test('counts only my own copies before it, skipping other gift-givers’ copies and group gifts', () => {
    const copies = [mine, theirs, group, mine];
    expect(soloCopyNumber(copies, 0, 'ada')).toBe(0);
    expect(soloCopyNumber(copies, 3, 'ada')).toBe(1);
  });
});
