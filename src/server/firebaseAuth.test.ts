import assert from 'node:assert/strict';
import test from 'node:test';
import { AuthVerificationError, extractBearerToken, verifyBearerToken } from './firebaseAuth';

test('extractBearerToken parses valid Bearer header and handles empty header', () => {
  assert.equal(extractBearerToken(undefined), null);
  assert.equal(extractBearerToken('   '), null);
  assert.equal(extractBearerToken('Bearer abc.def.ghi'), 'abc.def.ghi');
  assert.equal(extractBearerToken('bearer   token-123  '), 'token-123');
});

test('extractBearerToken rejects malformed authorization headers', () => {
  assert.throws(
    () => extractBearerToken('Basic xyz'),
    (err: unknown) => err instanceof AuthVerificationError && err.status === 401
  );
  assert.throws(
    () => extractBearerToken('Bearer '),
    (err: unknown) => err instanceof AuthVerificationError && err.status === 401
  );
});

test('verifyBearerToken returns null for unauthenticated requests and rejects invalid tokens', async () => {
  const guest = await verifyBearerToken(undefined);
  assert.equal(guest, null);

  await assert.rejects(
    () => verifyBearerToken('Bearer not-a-valid-jwt'),
    (err: unknown) => err instanceof AuthVerificationError && err.status === 401
  );
});
