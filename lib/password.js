const crypto = require('crypto');
const { promisify } = require('util');

const scrypt = promisify(crypto.scrypt);
const SCRYPT_OPTIONS = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const SALT_BYTES = 16;
const HASH_BYTES = 64;

async function hashPassword(password) {
  const salt = crypto.randomBytes(SALT_BYTES);
  const hash = await scrypt(password, salt, HASH_BYTES, SCRYPT_OPTIONS);
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`;
}

async function verifyPassword(password, storedHash) {
  const parts = typeof storedHash === 'string' ? storedHash.split('$') : [];
  const isValidHash = parts.length === 3 && parts[0] === 'scrypt';
  const salt = isValidHash ? Buffer.from(parts[1], 'base64') : Buffer.alloc(SALT_BYTES);
  const expected = isValidHash ? Buffer.from(parts[2], 'base64') : Buffer.alloc(HASH_BYTES);
  const safeSalt = salt.length === SALT_BYTES ? salt : Buffer.alloc(SALT_BYTES);
  const safeExpected = expected.length === HASH_BYTES ? expected : Buffer.alloc(HASH_BYTES);
  const actual = await scrypt(password, safeSalt, HASH_BYTES, SCRYPT_OPTIONS);
  const matches = crypto.timingSafeEqual(actual, safeExpected);
  return isValidHash && salt.length === SALT_BYTES && expected.length === HASH_BYTES && matches;
}

function isValidPassword(password) {
  return typeof password === 'string' && password.length >= 8 && password.length <= 128;
}

module.exports = { hashPassword, verifyPassword, isValidPassword };
