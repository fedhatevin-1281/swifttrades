const test = require('node:test');
const assert = require('node:assert/strict');

process.env.SUPABASE_URL = 'https://project.invalid';
process.env.SUPABASE_SECRET_KEY = 'test-secret';
process.env.SUPABASE_ANON_KEY = 'test-anon';

const handler = require('../api/admin-auth');
const originalFetch = global.fetch;
let updatedPassword;

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' }
  });
}

global.fetch = async (input, init = {}) => {
  const url = new URL(input);
  if (url.pathname.endsWith('/auth/v1/token')) {
    const body = JSON.parse(init.body);
    if (body.email !== 'admin@example.com' || body.password !== 'valid admin password') {
      return jsonResponse({ error: 'invalid_grant' }, 400);
    }
    return jsonResponse({ access_token: 'verified-admin-token' });
  }
  if (url.pathname.endsWith('/auth/v1/user')) {
    if (init.method === 'PUT') {
      updatedPassword = JSON.parse(init.body).password;
      return jsonResponse({ email: 'admin@example.com' });
    }
    return jsonResponse({
      email: 'admin@example.com',
      email_confirmed_at: '2026-01-01T00:00:00Z'
    });
  }
  if (url.pathname.endsWith('/rest/v1/admin_users')) {
    const email = url.searchParams.get('email');
    return jsonResponse(email === 'eq.admin@example.com'
      ? [{ id: 'admin-1', email: 'admin@example.com', is_active: true }]
      : []);
  }
  throw new Error(`Unexpected mock request: ${url}`);
};

function createResponse() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(value) {
      this.body = value;
      return this;
    }
  };
}

test.after(() => {
  global.fetch = originalFetch;
});

test('password sign-in returns a token only for an allowlisted verified admin', async () => {
  const res = createResponse();
  await handler({
    method: 'POST',
    headers: {},
    body: {
      action: 'password_sign_in',
      email: 'admin@example.com',
      password: 'valid admin password'
    }
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.admin.email, 'admin@example.com');
  assert.equal(res.body.accessToken, 'verified-admin-token');
});

test('a verified allowlisted admin can set a personal Supabase Auth password', async () => {
  const res = createResponse();
  await handler({
    method: 'POST',
    headers: { authorization: 'Bearer verified-admin-token' },
    body: { action: 'set_password', password: 'new personal password' }
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(updatedPassword, 'new personal password');
  assert.equal(res.body.success, true);
});

test('setting a password requires a verified admin session', async () => {
  const res = createResponse();
  await handler({
    method: 'POST',
    headers: {},
    body: { action: 'set_password', password: 'new personal password' }
  }, res);

  assert.equal(res.statusCode, 401);
});
