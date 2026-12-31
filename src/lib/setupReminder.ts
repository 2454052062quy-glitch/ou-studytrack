export const SETUP_REMINDER_MUTE_KEY = 'ou-track-setup-reminder-mute-v1';
export const SETUP_REMINDER_SESSION_KEY = 'ou-track-setup-reminder-session-v1';

export interface SetupReminderEligibilityInput {
  authReady: boolean;
  dataReady: boolean;
  pushChecked: boolean;
  isLoggedIn: boolean;
  pushActiveOnDevice: boolean;
  mutedPermanently: boolean;
  dismissedThisSession: boolean;
  seasonalSplashOpen: boolean;
}

/**
 * Pure decision helper: determines whether the Push & Account activation
 * checklist modal should automatically appear when the user opens OUMate.
 */
export function shouldAutoShowSetupReminder(
  input: SetupReminderEligibilityInput,
): boolean {
  if (!input.authReady || !input.dataReady || !input.pushChecked) return false;
  if (input.seasonalSplashOpen) return false;
  if (input.mutedPermanently || input.dismissedThisSession) return false;
  // Once the user is signed in AND has active Web Push on this device, never nudge again.
  if (input.isLoggedIn && input.pushActiveOnDevice) return false;
  return true;
}

export function isSetupReminderMuted(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(SETUP_REMINDER_MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setSetupReminderMuted(muted: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    if (muted) {
      window.localStorage.setItem(SETUP_REMINDER_MUTE_KEY, '1');
    } else {
      window.localStorage.removeItem(SETUP_REMINDER_MUTE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function isSetupReminderDismissedThisSession(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.sessionStorage.getItem(SETUP_REMINDER_SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

export function markSetupReminderDismissedThisSession(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(SETUP_REMINDER_SESSION_KEY, '1');
  } catch {
    // Ignore storage errors
  }
}
