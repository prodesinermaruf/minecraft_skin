import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const rulesContent = fs.readFileSync('firestore.rules', 'utf8');

test('firestore.rules includes global default-deny safety net', () => {
  assert.match(rulesContent, /match \/\{document=\*\*\} \{\s*allow read, write: if false;\s*\}/);
});

test('firestore.rules enforces email verification and valid IDs', () => {
  assert.match(rulesContent, /request\.auth\.token\.email_verified == true/);
  assert.match(rulesContent, /function isValidId\(id\)/);
  assert.match(rulesContent, /id\.matches\('\^\[a-zA-Z0-9_\\\\-\]\+\$'\)/);
});

test('firestore.rules enforces strict keys, immutable ownerId, and server timestamps', () => {
  assert.match(rulesContent, /data\.keys\(\)\.hasAll/);
  assert.match(rulesContent, /data\.keys\(\)\.hasOnly/);
  assert.match(rulesContent, /incoming\(\)\.ownerId == existing\(\)\.ownerId/);
  assert.match(rulesContent, /incoming\(\)\.createdAt == existing\(\)\.createdAt/);
  assert.match(rulesContent, /incoming\(\)\.updatedAt == request\.time/);
});

test('firestore.rules secures list queries with resource.data.ownerId and prevents history mutation', () => {
  assert.match(rulesContent, /allow list: if isValidId\(userId\) && isOwner\(userId\) && resource\.data\.ownerId == request\.auth\.uid;/);
  assert.match(rulesContent, /allow update: if false;/);
});
