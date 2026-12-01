const { sbFetch, SUPABASE_URL, SUPABASE_AUTH_KEY } = require('./supabase');

async function getVerifiedSupabaseUser(req) {
  const authorization = req.headers && req.headers.authorization;
  const match = typeof authorization === 'string' && authorization.match(/^Bearer\s+(\S+)$/i);
  if (!match) return null;
  if (!SUPABASE_URL || !SUPABASE_AUTH_KEY) {
    throw new Error('Supabase authentication is not configured');
  }

  const response = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: {
      apikey: SUPABASE_AUTH_KEY,
      Authorization: `Bearer ${match[1]}`
    }
  });
  if (!response.ok) return null;

  const user = await response.json();
  if (!(user.email_confirmed_at || user.confirmed_at)) return null;
  return user;
}

async function findUserByEmail(email) {
  const rows = await sbFetch(`users?email=eq.${encodeURIComponent(email)}&limit=1`);
  return Array.isArray(rows) ? rows[0] || null : null;
}

module.exports = { getVerifiedSupabaseUser, findUserByEmail };
