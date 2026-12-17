import { describe, expect, it } from 'vitest';
import { blankKeys, fillBlanks, missingBlanks, normalizeBlanks, splitBlanks } from '../src/lib/blanks';

describe('blankKeys', () => {
  it('lists each blank once, in order', () => {
    expect(blankKeys('Flight {flight} at {time}, flight {flight} again')).toEqual(['flight', 'time']);
  });
  it('returns nothing when there are no blanks', () => {
    expect(blankKeys('Please wait here.')).toEqual([]);
  });
});

describe('fillBlanks', () => {
  const tpl = 'Your {bags} bag(s) will arrive on flight {flight}.';

  it('fills every blank', () => {
    expect(fillBlanks(tpl, { bags: '2', flight: 'Q2 401' })).toBe('Your 2 bag(s) will arrive on flight Q2 401.');
  });
  it('shows the placeholder for missing or blank-only values', () => {
    expect(fillBlanks(tpl, { bags: '  ' })).toBe('Your ___ bag(s) will arrive on flight ___.');
    expect(fillBlanks(tpl, undefined, '')).toBe('Your  bag(s) will arrive on flight .');
  });
  it('trims values', () => {
    expect(fillBlanks('{gate}', { gate: '  3A ' })).toBe('3A');
  });
  it('fills repeated blanks and works in RTL and CJK text', () => {
    expect(fillBlanks('ستاسو الوتنه {flight} ده. {flight}', { flight: 'Q2401' })).toBe('ستاسو الوتنه Q2401 ده. Q2401');
    expect(fillBlanks('您的航班{flight}延误了。', { flight: 'NR123' })).toBe('您的航班NR123延误了。');
  });
  it('does not treat other brackets as blanks', () => {
    expect(fillBlanks('{ not a blank } {}', { 'not a blank': 'x' })).toBe('{ not a blank } {}');
  });
  it('does not interpret $ patterns in values', () => {
    expect(fillBlanks('Fee: {kg}', { kg: '$&$1' })).toBe('Fee: $&$1');
  });
});

describe('missingBlanks', () => {
  it('lists blanks without a value', () => {
    expect(missingBlanks('{flight} {time} {gate}', { flight: 'X', time: ' ' })).toEqual(['time', 'gate']);
  });
});

describe('normalizeBlanks', () => {
  it('turns [Flight] and { Flight } into {flight}', () => {
    expect(normalizeBlanks('Flight [Flight] at { Time }')).toBe('Flight {flight} at {time}');
  });
  it('removes spaces inside names', () => {
    expect(normalizeBlanks('{flight no}')).toBe('{flightno}');
  });
  it('leaves normal text alone', () => {
    expect(normalizeBlanks('Gate 3 (A) is open.')).toBe('Gate 3 (A) is open.');
  });
});

describe('splitBlanks', () => {
  it('splits text and blanks for inline inputs', () => {
    expect(splitBlanks('Flight {flight} at {time}.')).toEqual([{ text: 'Flight ' }, { blank: 'flight' }, { text: ' at ' }, { blank: 'time' }, { text: '.' }]);
  });
});
