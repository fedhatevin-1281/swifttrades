const test = require('node:test');
const assert = require('node:assert/strict');
const { hashPassword, verifyPassword, isValidPassword } = require('../lib/password');

test('password hashes verify without storing plaintext', async () => {
  const password = 'correct horse battery staple';
  const hash = await hashPassword(password);

  assert.notEqual(hash, password);
  assert.match(hash, /^scrypt\$/);
  assert.equal(await verifyPassword(password, hash), true);
  assert.equal(await verifyPassword('incorrect password', hash), false);
});

test('malformed or missing hashes never verify', async () => {
  assert.equal(await verifyPassword('some password', null), false);
  assert.equal(await verifyPassword('some password', 'invalid'), false);
});

test('passwords are limited to 8-128 characters', () => {
  assert.equal(isValidPassword('short'), false);
  assert.equal(isValidPassword('12345678'), true);
  assert.equal(isValidPassword('x'.repeat(128)), true);
  assert.equal(isValidPassword('x'.repeat(129)), false);
});
