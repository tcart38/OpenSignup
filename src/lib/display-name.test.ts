import { describe, expect, it } from 'vitest';
import { firstNameLastInitial } from './display-name';

describe('firstNameLastInitial', () => {
  it.each([
    ['Pat Smith', 'Pat S.'],
    ['  pat   smith  ', 'pat S.'],
    ['Mary Ann van Dyke', 'Mary D.'],
    ['Pat', 'Pat'],
    ['Åsa Öberg', 'Åsa Ö.'],
    ['', ''],
  ])('%j reads %j', (name, expected) => {
    expect(firstNameLastInitial(name)).toBe(expected);
  });
});
