import { isAccessTokenPayload } from './auth.config';

describe('isAccessTokenPayload', () => {
  const valid = {
    sub: 'u1',
    aid: 'a1',
    sid: 's1',
    perms: ['groups.read:own'],
    pendingEvaluation: false,
    waitingList: false,
  };

  it('accepts the shape the app issues', () => {
    expect(isAccessTokenPayload(valid)).toBe(true);
  });

  it('accepts a token issued before SCRUM-88, whatever its mustChangePassword said', () => {
    // The claim is no longer read: a user flagged before the deploy is not held back by it.
    expect(isAccessTokenPayload({ ...valid, mustChangePassword: true })).toBe(true);
    expect(isAccessTokenPayload({ ...valid, mustChangePassword: false })).toBe(true);
  });

  it.each([
    [
      'no pendingEvaluation (a token issued before US-42)',
      { ...valid, pendingEvaluation: undefined },
    ],
    ['pendingEvaluation as a string', { ...valid, pendingEvaluation: 'true' }],
    ['no waitingList (a token issued before SCRUM-89)', { ...valid, waitingList: undefined }],
    ['waitingList as a string', { ...valid, waitingList: 'false' }],
    ['no perms', { ...valid, perms: undefined }],
    ['a perms entry that is not a string', { ...valid, perms: [1] }],
    ['no sid', { ...valid, sid: undefined }],
    ['null', null],
  ])('refuses %s', (_label, payload) => {
    expect(isAccessTokenPayload(payload)).toBe(false);
  });
});
