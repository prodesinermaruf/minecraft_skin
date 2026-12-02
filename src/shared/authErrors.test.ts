import assert from 'node:assert/strict';
import test from 'node:test';
import { formatFirebaseAuthError, getSkinCreationAuthError } from './authErrors';

test('formatFirebaseAuthError explains auth/unauthorized-domain with hostname and projectId', () => {
  const msg = formatFirebaseAuthError(
    { code: 'auth/unauthorized-domain' },
    'minecraftskin-tau.vercel.app',
    'ai-studio-applet-webapp-8fe1c'
  );
  assert.ok(msg.includes('minecraftskin-tau.vercel.app'));
  assert.ok(msg.includes('ai-studio-applet-webapp-8fe1c'));
  assert.ok(msg.includes('Authorized domains'));
});

test('formatFirebaseAuthError handles popup-blocked and closed popups', () => {
  assert.match(
    formatFirebaseAuthError({ code: 'auth/popup-blocked' }, 'localhost', 'proj'),
    /allow popups/i
  );
  assert.match(
    formatFirebaseAuthError({ code: 'auth/popup-closed-by-user' }, 'localhost', 'proj'),
    /closed before completing/i
  );
});

test('getSkinCreationAuthError blocks skin creation when unauthenticated and allows authenticated users', () => {
  assert.match(getSkinCreationAuthError(false) || '', /sign in required/i);
  assert.equal(getSkinCreationAuthError(true), null);
});
