import { MEET_CODE_PATTERN } from '@kidzzy/shared';

/**
 * A Google Meet link: https://meet.google.com/abc-defg-hij, with an optional query string (the
 * "?authuser=1" or "?pli=1" a browser adds) and an optional trailing slash. Nothing else: not
 * another host, not http, not a path after the code.
 */
const MEET_LINK = /^https:\/\/meet\.google\.com\/([a-z]{3}-[a-z]{4}-[a-z]{3})\/?(\?[^#\s]*)?$/i;

/**
 * The meeting code of a Meet link, lowercased (SCRUM-90), or null when the text is not a Meet
 * link. Only the code is stored: it is what the nightly evaluations name the meeting by.
 */
export function parseMeetLink(link: string): string | null {
  const match = MEET_LINK.exec(link.trim());
  if (!match) return null;
  const code = match[1].toLowerCase();
  return MEET_CODE_PATTERN.test(code) ? code : null;
}
