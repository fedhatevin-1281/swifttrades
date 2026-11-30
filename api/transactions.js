const { isConfigured, sbFetch } = require('../lib/supabase');

module.exports = async function handler(req, res) {
  if (!isConfigured()) {
    return res.status(503).json({ success: false, error: 'Supabase not configured' });
  }

  try {
    const q = req.query || {};
    const username = q.username || '';
    
    if (!username) {
      return res.status(400).json({ success: false, error: 'username required' });
    }

    console.log('=== FETCH TRANSACTIONS ===');
    console.log('Username:', username);

    // Fetch transactions for the user (sorted by newest first)
    console.log('Querying transactions table...');
    const transactions = await sbFetch(
      `transactions?username=ilike.${encodeURIComponent(username)}&order=created_at.desc&limit=100`
    );

    console.log('Transactions found:', Array.isArray(transactions) ? transactions.length : 0);

    return res.status(200).json({
      success: true,
      transactions: Array.isArray(transactions) ? transactions : []
    });
  } catch (err) {
    console.error('Transaction fetch error:', err.message);
    return res.status(500).json({ success: false, error: err.message });
  }
};
