/**
 * "Continue with Google" on the Create account screen (Phase 9, 30 Nov 2026).
 *
 * Google sign-in, and the date-of-birth / account-type steps a new Google
 * account walks through, all live in (auth)/login.tsx, because the token pair
 * they hold must not cross a route. So the register screen does not start
 * Google itself: it sets this flag and goes back, and the sign-in screen starts
 * Google the moment it is in front again. One flag, read once.
 */
let pending = false;

export function requestGoogleFromRegister(): void {
  pending = true;
}

/** True once, if the register screen asked for Google. */
export function takeGoogleRequest(): boolean {
  const was = pending;
  pending = false;
  return was;
}
