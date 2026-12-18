import { isValidCalendarDate, isValidUtcDateTime } from '../../src/validators/dateValidator';

describe('isValidCalendarDate', () => {
  it.each(['2026-10-07', '2028-02-29', '2026-12-31', '2026-01-01'])('accepts %s', (value) => {
    expect(isValidCalendarDate(value)).toBe(true);
  });

  it.each(['2026-13-45', '2026-02-29', '2026-04-31', '2026-00-10', '2026-01-00', '2026-1-01', '07-10-2026', ''])(
    'rejects %s',
    (value) => {
      expect(isValidCalendarDate(value)).toBe(false);
    },
  );
});

describe('isValidUtcDateTime', () => {
  it.each(['2026-12-18T14:19:39.101Z', '2026-12-18T23:59:59Z', '2028-02-29T00:00:00.000Z'])('accepts %s', (value) => {
    expect(isValidUtcDateTime(value)).toBe(true);
  });

  it.each([
    '2026-99-99T99:99:99Z',
    '2026-12-18T24:00:00Z',
    '2026-12-18T10:60:00Z',
    '2026-12-18T10:00:60Z',
    '2026-02-30T10:00:00.000Z',
    '2026-12-18T10:00:00',
    '2026-12-18',
  ])('rejects %s', (value) => {
    expect(isValidUtcDateTime(value)).toBe(false);
  });
});
