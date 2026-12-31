import { describe, expect, it } from 'vitest';
import { shouldAutoShowSetupReminder } from '../src/lib/setupReminder';
import { buildInAppNotifications } from '../src/lib/notifications';

describe('setupReminder eligibility & bell nudge', () => {
  const readyBase = {
    authReady: true,
    dataReady: true,
    pushChecked: true,
    isLoggedIn: false,
    pushActiveOnDevice: false,
    mutedPermanently: false,
    dismissedThisSession: false,
    seasonalSplashOpen: false,
  };

  it('auto-shows for guest users who have not muted or dismissed', () => {
    expect(shouldAutoShowSetupReminder(readyBase)).toBe(true);
  });

  it('auto-shows for logged-in users on a device without Push enabled', () => {
    expect(
      shouldAutoShowSetupReminder({
        ...readyBase,
        isLoggedIn: true,
        pushActiveOnDevice: false,
      }),
    ).toBe(true);
  });

  it('never shows once user is logged in AND has active Push on this device', () => {
    expect(
      shouldAutoShowSetupReminder({
        ...readyBase,
        isLoggedIn: true,
        pushActiveOnDevice: true,
      }),
    ).toBe(false);
  });

  it('respects permanent mute checkbox, session dismissal, hydration readiness, and seasonal splash', () => {
    expect(shouldAutoShowSetupReminder({ ...readyBase, mutedPermanently: true })).toBe(false);
    expect(shouldAutoShowSetupReminder({ ...readyBase, dismissedThisSession: true })).toBe(false);
    expect(shouldAutoShowSetupReminder({ ...readyBase, authReady: false })).toBe(false);
    expect(shouldAutoShowSetupReminder({ ...readyBase, pushChecked: false })).toBe(false);
    expect(shouldAutoShowSetupReminder({ ...readyBase, seasonalSplashOpen: true })).toBe(false);
  });

  it('adds high-priority Bell notifications for guests and devices without Push, and hides when complete', () => {
    const guestItems = buildInAppNotifications({
      tasks: [],
      sessions: [],
      weather: null,
      isLoggedIn: false,
      pushActiveOnDevice: false,
    });
    expect(guestItems.some((i) => i.id === 'setup-account-push-nudge')).toBe(true);

    const noPushItems = buildInAppNotifications({
      tasks: [],
      sessions: [],
      weather: null,
      isLoggedIn: true,
      pushActiveOnDevice: false,
    });
    expect(noPushItems.some((i) => i.id === 'setup-push-only-nudge')).toBe(true);

    const completeItems = buildInAppNotifications({
      tasks: [],
      sessions: [],
      weather: null,
      isLoggedIn: true,
      pushActiveOnDevice: true,
    });
    expect(completeItems.some((i) => i.id.startsWith('setup-'))).toBe(false);
  });
});
