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

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }
  if (!isAdminConfigured()) {
    return res.status(503).json({ success: false, error: 'Database not configured' });
  }

  try {
    const authorization = req.headers && req.headers.authorization;
    if (typeof authorization === 'string' && /^Bearer\s+\S+$/i.test(authorization)) {
      const admin = await getAdminFromRequest(req);
      if (!admin) {
        return res.status(401).json({ success: false, error: 'A valid admin sign-in is required.' });
      }
      return res.status(200).json({ success: true, admin: publicAdmin(admin) });
    }

    const email = String((req.body && req.body.email) || '').trim().toLowerCase();
    if (!email) {
      return res.status(400).json({ success: false, error: 'Email is required' });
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
