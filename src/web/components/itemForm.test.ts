import { describe, expect, test } from 'bun:test';
import { ApiError } from '../api';
import { saveErrors } from './itemForm';

const fallback = 'Couldn’t save your change. Try again.';

describe('saveErrors', () => {
  test('tells the member the app didn’t save their change when the server fails', () => {
    expect(saveErrors(new ApiError(502, undefined), fallback)).toEqual({
      form: 'Wishlists is having trouble right now. Couldn’t save your change. Try again.',
    });
  });

  test('says the same when the phone can’t reach the server', () => {
    expect(saveErrors(new TypeError('Failed to fetch'), fallback).form).toStartWith('Wishlists is having trouble');
  });

  test('keeps validation messages as they are', () => {
    const error = new ApiError(400, {
      title: 'One or more validation errors occurred.',
      errors: { Name: ['Too long'] },
    });
    expect(saveErrors(error, fallback)).toEqual({ form: 'One or more validation errors occurred.', name: 'Too long' });
  });
});
