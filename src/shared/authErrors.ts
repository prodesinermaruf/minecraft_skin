export function formatFirebaseAuthError(
  err: unknown,
  hostname: string,
  projectId: string
): string {
  const code = (err as { code?: string } | null)?.code || '';
  const rawMessage = err instanceof Error ? err.message : String(err || '');

  if (code === 'auth/unauthorized-domain' || rawMessage.includes('auth/unauthorized-domain')) {
    const safeHost = hostname || 'this domain';
    return `Domain "${safeHost}" is not authorized in Firebase Authentication. Add "${safeHost}" under Firebase Console → Authentication → Settings → Authorized domains (project: ${projectId}).`;
  }
  if (code === 'auth/operation-not-allowed' || rawMessage.includes('auth/operation-not-allowed')) {
    return `This sign-in provider is not enabled yet in Firebase Console (Authentication → Sign-in method, project: ${projectId}).`;
  }
  if (code === 'auth/popup-blocked' || rawMessage.includes('auth/popup-blocked')) {
    return 'Browser blocked the Google sign-in popup. Please allow popups and try again.';
  }
  if (
    code === 'auth/popup-closed-by-user' ||
    code === 'auth/cancelled-popup-request' ||
    rawMessage.includes('auth/popup-closed-by-user')
  ) {
    return 'Google sign-in popup was closed before completing.';
  }
  return rawMessage || 'Authentication failed. Please try again.';
}

export function getSkinCreationAuthError(isAuthenticated: boolean): string | null {
  return isAuthenticated
    ? null
    : 'Sign in required: please log in with Google or email before creating or editing a skin.';
}

