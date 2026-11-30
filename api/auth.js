const { isConfigured, sbFetch, findOrCreateUser } = require('../lib/supabase');

module.exports = async function handler(req, res) {
  if (!isConfigured()) {
    return res.status(503).json({ success: false, error: 'Supabase not configured' });
  }
  try {
    const q = req.query || {};
    const username = q.username || (req.body && req.body.username) || '';
    if (!username) return res.status(400).json({ success: false, error: 'username required' });

    console.log('=== AUTH REQUEST ===');
    console.log('Username:', username);
    console.log('Email:', q.email || '(none)');
    console.log('Phone:', q.phone || '(none)');

    const user = await findOrCreateUser({ username, email: q.email || '', phone: q.phone || '' });
    
    console.log('✓ Auth successful, returning user data');
    return res.status(200).json({
      success: true,
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        phone: user.phone,
        balance: Number(user.real_balance),
        real_balance: Number(user.real_balance),
        demo_balance: Number(user.demo_balance),
        sim_access: Boolean(user.sim_access)
      }
    });
  } catch (err) {
    console.error('✗ Auth error:', err.message);
    // Check for email duplicate constraint error
    if (err.message && err.message.includes('duplicate key')) {
      console.error('Detected duplicate key error');
      return res.status(409).json({ 
        success: false, 
        error: 'Email already registered. Please log in or use a different email.',
        code: 'DUPLICATE_EMAIL'
      });
    }
    // Check for our custom email error
    if (err.message && err.message.includes('already registered')) {
      console.error('Email already registered (caught early)');
      return res.status(409).json({ 
        success: false, 
        error: err.message,
        code: 'DUPLICATE_EMAIL'
      });
    }
    return res.status(500).json({ success: false, error: err.message });
  }
};
