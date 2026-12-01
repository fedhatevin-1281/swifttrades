const { sbFetch } = require('./supabase');
const { getVerifiedSupabaseUser } = require('./supabase-user');

async function getAdminFromRequest(req) {
  const user = await getVerifiedSupabaseUser(req);
  if (!user) return null;
  const email = String(user.email || '').trim().toLowerCase();
  if (!email) return null;

  const rows = await sbFetch(
    `admin_users?email=eq.${encodeURIComponent(email)}&is_active=eq.true&limit=1`
  );
  return Array.isArray(rows) ? rows[0] || null : null;
}

module.exports = { getAdminFromRequest };
