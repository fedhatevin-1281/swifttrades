const {
  isServiceRoleConfigured,
  sbFetch,
  SUPABASE_URL,
  SUPABASE_AUTH_KEY
} = require('../lib/supabase');
const { hashPassword, verifyPassword, isValidPassword } = require('../lib/password');
const { getVerifiedSupabaseUser, findUserByEmail } = require('../lib/supabase-user');
const { getAuthRedirectUrl } = require('../lib/auth-redirect');

function publicUser(user) {
  return {
    id: user.id,
    username: user.username,
    email: user.email || '',
    phone: user.phone || '',
    balance: Number(user.real_balance || 0),
    real_balance: Number(user.real_balance || 0),
    demo_balance: Number(user.demo_balance || 0),
    sim_access: Boolean(user.sim_access),
    created_at: user.created_at
  };
}

function validateUsername(username) {
  return typeof username === 'string' &&
    username.length >= 3 &&
    username.length <= 30 &&
    /^[a-zA-Z0-9_]+$/.test(username);
}

function validEmail(email) {
  return !email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

async function findUserByIdentifier(identifier) {
  if (identifier.includes('@') ? !validEmail(identifier) : !validateUsername(identifier)) {
    return null;
  }
  const field = identifier.includes('@') ? 'email' : 'username';
  const operator = field === 'email' ? 'eq' : 'ilike';
  const rows = await sbFetch(
    `users?${field}=${operator}.${encodeURIComponent(identifier)}&limit=1`
  );
  return Array.isArray(rows) ? rows[0] || null : null;
}

async function getAccount(req, res) {
  const query = req.query || {};
  const userId = String(query.user_id || '').trim();
  let user;
  if (userId) {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId)) {
      return res.status(400).json({ success: false, error: 'Invalid user id.' });
    }
    const rows = await sbFetch(
      `users?id=eq.${encodeURIComponent(userId)}&select=id,username,email,phone,real_balance,demo_balance,sim_access,created_at&limit=1`
    );
    user = Array.isArray(rows) ? rows[0] || null : null;
  } else {
    const identifier = String(query.username || '').trim();
    if (!identifier) return res.status(400).json({ success: false, error: 'username required' });
    user = await findUserByIdentifier(identifier.includes('@') ? identifier.toLowerCase() : identifier);
  }
  if (!user) return res.status(404).json({ success: false, error: 'Account not found.' });
  return res.status(200).json({ success: true, user: publicUser(user) });
}

async function register(body, res) {
  const username = String(body.username || '').trim();
  const phone = String(body.phone || '').trim();
  const email = String(body.email || '').trim().toLowerCase();
  const password = body.password;

  if (!validateUsername(username)) {
    return res.status(400).json({ success: false, error: 'Username must be 3-30 characters using letters, numbers, or underscores.' });
  }
  if (phone.replace(/\D/g, '').length < 9) {
    return res.status(400).json({ success: false, error: 'Enter a valid phone number.' });
  }
  if (!validEmail(email)) {
    return res.status(400).json({ success: false, error: 'Enter a valid email address.' });
  }
  if (!isValidPassword(password)) {
    return res.status(400).json({ success: false, error: 'Password must be 8-128 characters.' });
  }

  const existingByUsername = await sbFetch(
    `users?username=ilike.${encodeURIComponent(username)}&limit=1`
  );
  if (Array.isArray(existingByUsername) && existingByUsername.length > 0) {
    return res.status(409).json({ success: false, error: 'That username is already in use.' });
  }
  if (email) {
    const existingByEmail = await sbFetch(
      `users?email=eq.${encodeURIComponent(email)}&limit=1`
    );
    if (Array.isArray(existingByEmail) && existingByEmail.length > 0) {
      return res.status(409).json({ success: false, error: 'That email is already registered.' });
    }
  }

  const passwordHash = await hashPassword(password);
  const created = await sbFetch('users', {
    method: 'POST',
    prefer: 'return=representation',
    body: {
      username,
      email: email || null,
      phone,
      password_hash: passwordHash
    }
  });
  const user = Array.isArray(created) ? created[0] : created;
  return res.status(201).json({ success: true, user: publicUser(user) });
}

async function login(body, res) {
  const identifier = String(body.identifier || body.username || '').trim();
  const password = body.password;
  if (!identifier || !isValidPassword(password)) {
    return res.status(401).json({ success: false, error: 'Invalid username/email or password.' });
  }

  const user = await findUserByIdentifier(identifier.includes('@') ? identifier.toLowerCase() : identifier);
  if (!user || !(await verifyPassword(password, user.password_hash))) {
    return res.status(401).json({
      success: false,
      error: 'Invalid username/email or password. Existing accounts can set a password using the email link below.'
    });
  }

  return res.status(200).json({ success: true, user: publicUser(user) });
}

async function requestPasswordSetup(body, req, res) {
  if (!isServiceRoleConfigured() || !SUPABASE_URL || !SUPABASE_AUTH_KEY) {
    return res.status(503).json({ success: false, error: 'Secure password setup is not configured.' });
  }

  const email = String(body.email || '').trim().toLowerCase();
  if (!validEmail(email) || !email) {
    return res.status(400).json({ success: false, error: 'Enter the email address on your account.' });
  }

  const user = await findUserByEmail(email);
  if (user) {
    const redirectUrl = getAuthRedirectUrl(req, 'profile.html', 'USER_AUTH_REDIRECT_URL');
    const otpRes = await fetch(
      `${SUPABASE_URL}/auth/v1/otp?redirect_to=${encodeURIComponent(redirectUrl)}`,
      {
        method: 'POST',
        headers: {
          apikey: SUPABASE_AUTH_KEY,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ email, create_user: true })
      }
    );
    if (!otpRes.ok) {
      console.error('Supabase failed to send password setup link:', otpRes.status);
      return res.status(502).json({ success: false, error: 'Could not send the setup link. Check Supabase Auth email and redirect settings.' });
    }
  }

  return res.status(200).json({
    success: true,
    message: 'If an account exists for that email, a secure password setup link has been sent.'
  });
}

async function setPassword(body, req, res) {
  if (!isServiceRoleConfigured()) {
    return res.status(503).json({ success: false, error: 'Secure password setup is not configured.' });
  }
  if (!isValidPassword(body.password)) {
    return res.status(400).json({ success: false, error: 'Password must be 8-128 characters.' });
  }

  const authUser = await getVerifiedSupabaseUser(req);
  if (!authUser || !authUser.email) {
    return res.status(401).json({ success: false, error: 'Verify the sign-in link before setting a password.' });
  }

  const user = await findUserByEmail(String(authUser.email).trim().toLowerCase());
  if (!user) {
    return res.status(404).json({ success: false, error: 'No Swift Trades account is linked to this verified email.' });
  }

  const passwordHash = await hashPassword(body.password);
  await sbFetch(`users?id=eq.${encodeURIComponent(user.id)}`, {
    method: 'PATCH',
    body: { password_hash: passwordHash, updated_at: new Date().toISOString() }
  });
  return res.status(200).json({ success: true, message: 'Password set. Please sign in with it.' });
}

module.exports = async function handler(req, res) {
  if (req.method === 'GET') {
    if (!isServiceRoleConfigured()) {
      return res.status(503).json({ success: false, error: 'Database not configured' });
    }
    if ((req.query || {}).action === 'me') {
      try {
        return await getAccount(req, res);
      } catch (err) {
        console.error('Account lookup error:', err.message);
        return res.status(500).json({ success: false, error: 'Account could not be loaded.' });
      }
    }
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }
  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }
  if (!isServiceRoleConfigured()) {
    return res.status(503).json({ success: false, error: 'Database not configured' });
  }

  const body = req.body || {};
  try {
    if (body.action === 'register') return await register(body, res);
    if (body.action === 'login') return await login(body, res);
    if (body.action === 'request_password_setup') return await requestPasswordSetup(body, req, res);
    if (body.action === 'set_password') return await setPassword(body, req, res);
    return res.status(400).json({ success: false, error: 'Unknown authentication action' });
  } catch (err) {
    console.error('Authentication error:', err.message);
    if (err.message && err.message.includes('duplicate key')) {
      return res.status(409).json({ success: false, error: 'Username or email is already registered.' });
    }
    return res.status(500).json({ success: false, error: 'Authentication could not be completed.' });
  }
};
