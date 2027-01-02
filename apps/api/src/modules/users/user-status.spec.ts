import { userStatus } from './user-status';

describe('userStatus', () => {
  it.each([
    [{ isActive: true, onWaitingList: false }, 'active'],
    [{ isActive: true, onWaitingList: true }, 'waiting'],
    [{ isActive: false, onWaitingList: false }, 'inactive'],
    // A deactivated account is inactive even if the waiting flag was left set.
    [{ isActive: false, onWaitingList: true }, 'inactive'],
  ])('%j is %s', (user, expected) => {
    expect(userStatus(user)).toBe(expected);
  });
});
