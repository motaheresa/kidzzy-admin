import { parseMeetLink } from './meet-link';

describe('parseMeetLink', () => {
  it.each([
    ['https://meet.google.com/abc-defg-hij', 'abc-defg-hij'],
    ['https://meet.google.com/abc-defg-hij/', 'abc-defg-hij'],
    ['https://meet.google.com/abc-defg-hij?authuser=1', 'abc-defg-hij'],
    ['  https://MEET.google.com/ABC-DEFG-HIJ?pli=1  ', 'abc-defg-hij'],
  ])('reads the code of %j', (link, code) => {
    expect(parseMeetLink(link)).toBe(code);
  });

  it.each([
    'http://meet.google.com/abc-defg-hij',
    'https://meet.google.com.evil.test/abc-defg-hij',
    'https://evil.test/meet.google.com/abc-defg-hij',
    'https://meet.google.com/abc-defg-hij/extra',
    'https://meet.google.com/abcdefghij',
    'https://meet.google.com/ab-defg-hij',
    'https://meet.google.com/abc-defg-hij#x',
    'https://zoom.us/j/123456',
    'abc-defg-hij',
    '',
  ])('refuses %j', (link) => {
    expect(parseMeetLink(link)).toBeNull();
  });
});
