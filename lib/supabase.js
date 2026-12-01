const SUPABASE_URL = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
// Prefer the secret key (service_role) for server-side ops; fall back to publishable (anon) key
const SUPABASE_KEY = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || '';
const SUPABASE_AUTH_KEY = process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_PUBLISHABLE_KEY || SUPABASE_KEY;
const HAS_SERVICE_ROLE_KEY = Boolean(process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY);

function isConfigured() {
  return Boolean(SUPABASE_URL && SUPABASE_KEY);
}

function isServiceRoleConfigured() {
  return Boolean(SUPABASE_URL && HAS_SERVICE_ROLE_KEY);
}

function isAdminConfigured() {
  return Boolean(isServiceRoleConfigured() && SUPABASE_AUTH_KEY);
}

async function sbFetch(path, { method = 'GET', body, headers = {}, prefer } = {}) {
  if (!isConfigured()) {
    throw new Error('Supabase is not configured (set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY)');
  }
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    method,
    headers: {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${SUPABASE_KEY}`,
      'Content-Type': 'application/json',
      ...(prefer ? { Prefer: prefer } : {}),
      ...headers
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {})
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok) {
    const msg = (data && (data.message || data.error_description || data.hint)) || `Supabase HTTP ${res.status}`;
    throw new Error(msg);
  }
  return data;
}

async function sbRpc(fnName, params = {}) {
  return sbFetch(`rpc/${fnName}`, { method: 'POST', body: params });
}

async function findOrCreateUser({ username, email = '', phone = '' }) {
  const clean = String(username || '').trim();
  if (!clean) throw new Error('Username is required');
  
  console.log('=== FIND OR CREATE USER ===');
  console.log('Username:', clean);
  console.log('Email:', email);
  console.log('Phone:', phone);
  
  // Check if username already exists
  console.log('Checking for existing username...');
  const existing = await sbFetch(`users?username=ilike.${encodeURIComponent(clean)}&limit=1`);
  if (Array.isArray(existing) && existing.length > 0) {
    console.log('✓ Found existing user by username:', existing[0].username);
    return existing[0];
  }
  console.log('✓ Username is new');
  
  // Check if email already exists (if email provided)
  if (email && email.trim()) {
    const cleanEmail = String(email).trim().toLowerCase();
    console.log('Checking for existing email:', cleanEmail);
    try {
      const emailExists = await sbFetch(`users?email=ilike.${encodeURIComponent(cleanEmail)}&limit=1`);
      if (Array.isArray(emailExists) && emailExists.length > 0) {
        console.error('✗ Email already exists:', cleanEmail);
        throw new Error(`Email "${cleanEmail}" is already registered. Please log in or use a different email.`);
      }
      console.log('✓ Email is new');
    } catch (emailCheckErr) {
      if (emailCheckErr.message && emailCheckErr.message.includes('already registered')) {
        throw emailCheckErr;
      }
      console.warn('Warning during email check:', emailCheckErr.message);
      // Continue anyway if it's just a query issue
    }
  }
  
  console.log('Creating new user...');
  const created = await sbFetch('users', {
    method: 'POST',
    prefer: 'return=representation',
    body: { username: clean, email: email ? String(email).trim().toLowerCase() : null, phone: phone || null }
  });
  const result = Array.isArray(created) ? created[0] : created;
  console.log('✓ User created:', result.id, result.username);
  return result;
}

module.exports = {
  isConfigured,
  isServiceRoleConfigured,
  isAdminConfigured,
  sbFetch,
  sbRpc,
  findOrCreateUser,
  SUPABASE_URL,
  SUPABASE_AUTH_KEY
};
