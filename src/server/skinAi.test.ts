import assert from 'node:assert/strict';
import test from 'node:test';
import { classifyGeminiError, extractJsonObject, GeminiApiError } from './skinAi';

test('extractJsonObject strips optional markdown code fences and surrounding prose', () => {
  assert.equal(extractJsonObject('{"ok":true}'), '{"ok":true}');
  assert.equal(extractJsonObject('```json\n{"ok":true}\n```'), '{"ok":true}');
  assert.equal(extractJsonObject('  ```\n{"a":1}\n```  '), '{"a":1}');
  assert.equal(extractJsonObject('Here is the JSON:\n{"ok":true}\nDone.'), '{"ok":true}');
});

test('classifyGeminiError maps API key, quota, and model errors to HTTP statuses', () => {
  const missing = classifyGeminiError(new GeminiApiError('Missing key', 503));
  assert.equal(missing.status, 503);

  const invalid = classifyGeminiError(new Error('API_KEY_INVALID: bad key'));
  assert.equal(invalid.status, 502);
  assert.match(invalid.message, /Settings > Secrets/);

  const quota = classifyGeminiError(new Error('429 RESOURCE_EXHAUSTED'));
  assert.equal(quota.status, 429);

  const notFound = classifyGeminiError(new Error('404 NOT_FOUND'));
  assert.equal(notFound.status, 502);
});
