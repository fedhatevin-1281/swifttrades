const {
  isAdminConfigured,
  sbFetch,
  SUPABASE_URL,
  SUPABASE_AUTH_KEY
} = require('../lib/supabase');
const { getAdminFromRequest } = require('../lib/require-admin');
const { getAuthRedirectUrl } = require('../lib/auth-redirect');

function publicAdmin(admin) {
  return {
    id: admin.id,
    email: admin.email,
    name: admin.name || admin.email
  };
}

function validEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

async function passwordSignIn(email, password, res) {
  if (!validEmail(email) || typeof password !== 'string' || password.length < 8 || password.length > 128) {
    return res.status(401).json({ success: false, error: 'Invalid email or password.' });
  }

  const authRes = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: {
      apikey: SUPABASE_AUTH_KEY,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ email, password })
  });
  if (!authRes.ok) {
    if (authRes.status >= 500) {
      console.error('Supabase password sign-in failed:', authRes.status);
    }
    return res.status(401).json({ success: false, error: 'Invalid email or password.' });
  }

  const authData = await authRes.json();
  if (!authData.access_token) {
    return res.status(502).json({ success: false, error: 'Could not complete admin sign-in.' });
  }

  const authorization = `Bearer ${authData.access_token}`;
  const admin = await getAdminFromRequest({ headers: { authorization } });
  if (!admin) {
    return res.status(403).json({ success: false, error: 'This account is not authorized for admin access.' });
  }

  return res.status(200).json({
    success: true,
    admin: publicAdmin(admin),
    accessToken: authData.access_token
  });
}

async function setAdminPassword(req, body, res) {
  const authorization = req.headers && req.headers.authorization;
  const match = typeof authorization === 'string' && authorization.match(/^Bearer\s+(\S+)$/i);
  if (!match) {
    return res.status(401).json({ success: false, error: 'A verified admin sign-in is required.' });
  }

  const admin = await getAdminFromRequest(req);
  if (!admin) {
    return res.status(401).json({ success: false, error: 'A verified admin sign-in is required.' });
  }

  const password = body.password;
  if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
    return res.status(400).json({ success: false, error: 'Password must be 8-128 characters.' });
  }

  const updateRes = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    method: 'PUT',
    headers: {
      apikey: SUPABASE_AUTH_KEY,
      Authorization: `Bearer ${match[1]}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ password })
  });
  if (!updateRes.ok) {
    console.error('Supabase failed to set admin password:', updateRes.status);
    return res.status(502).json({ success: false, error: 'Could not set the password. Try again or request a new email link.' });
  }

  return res.status(200).json({ success: true, message: 'Admin password set. You can use it for future sign-ins.' });
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }
  if (!isAdminConfigured()) {
    return res.status(503).json({ success: false, error: 'Database not configured' });
  }

  try {
    const body = req.body || {};
    const action = body.action;
    if (action === 'password_sign_in') {
      const email = String(body.email || '').trim().toLowerCase();
      return await passwordSignIn(email, body.password, res);
    }
    if (action === 'set_password') {
      return await setAdminPassword(req, body, res);
    }

    const authorization = req.headers && req.headers.authorization;
    if (typeof authorization === 'string' && /^Bearer\s+\S+$/i.test(authorization)) {
      const admin = await getAdminFromRequest(req);
      if (!admin) {
        return res.status(401).json({ success: false, error: 'A valid admin sign-in is required.' });
      }
      return res.status(200).json({ success: true, admin: publicAdmin(admin) });
    }

    const email = String(body.email || '').trim().toLowerCase();
    if (!validEmail(email)) {
      return res.status(400).json({ success: false, error: 'Enter a valid email address.' });
    }
    if (!SUPABASE_URL || !SUPABASE_AUTH_KEY) {
      return res.status(503).json({ success: false, error: 'Email authentication is not configured' });
    }

    const admins = await sbFetch(
      `admin_users?email=eq.${encodeURIComponent(email)}&is_active=eq.true&limit=1`
    );
    if (!Array.isArray(admins) || admins.length === 0) {
      return res.status(403).json({ success: false, error: 'This email is not authorized for admin access.' });
    }

    const redirectUrl = getAuthRedirectUrl(req, 'admin.html', 'ADMIN_AUTH_REDIRECT_URL');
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
      console.error('Supabase failed to send admin sign-in link:', otpRes.status);
      return res.status(502).json({
        success: false,
        error: 'Could not send a sign-in link. Check Supabase Auth email and redirect settings.'
      });
    }

    return res.status(200).json({
      success: true,
      message: 'A secure sign-in link has been sent to the authorized email address.'
    });
  } catch (err) {
    console.error('Admin authentication error:', err.message);
    return res.status(500).json({ success: false, error: 'Admin authentication is temporarily unavailable.' });
  }
};
