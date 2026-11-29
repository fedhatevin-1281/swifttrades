const { isConfigured, sbFetch } = require('../lib/supabase');

module.exports = async function handler(req, res) {
  if (!isConfigured()) {
    console.error('Deposits check: Supabase not configured');
    return res.status(503).json({ success: false, error: 'Supabase not configured' });
  }
  try {
    const q = req.query || {};
    const ref = q.reference || q.checkoutRequestId || '';
    
    console.log('=== DEPOSIT STATUS CHECK ===');
    console.log('Reference:', ref);
    console.log('Query params:', JSON.stringify(q, null, 2));
    
    if (!ref) {
      console.error('Missing reference parameter');
      return res.status(400).json({ success: false, error: 'reference required' });
    }

    console.log('Querying transactions table...');
    const rows = await sbFetch(
      `transactions?or=(reference.eq.${encodeURIComponent(ref)},checkout_request_id.eq.${encodeURIComponent(ref)})&limit=1`
    );
    const tx = Array.isArray(rows) ? rows[0] : null;
    
    console.log('Transaction found:', tx ? 'yes' : 'no');
    if (tx) {
      console.log('Transaction details:', {
        reference: tx.reference,
        status: tx.status,
        amount: tx.amount,
        username: tx.username
      });
    }
    
    if (!tx) {
      console.warn('No transaction found for reference:', ref);
      return res.status(404).json({ success: false, status: 'not_found' });
    }

    let balance = null;
    if (tx.status === 'completed' || tx.status === 'manual_credit') {
      console.log('Transaction completed, fetching user balance...');
      const users = await sbFetch(`users?username=ilike.${encodeURIComponent(tx.username)}&limit=1`);
      if (Array.isArray(users) && users[0]) {
        balance = Number(users[0].real_balance);
        console.log('User balance:', balance);
      }
    } else {
      console.log('Transaction status is pending, balance not fetched yet');
    }

    const response = {
      success: true,
      reference: tx.reference,
      status: tx.status === 'manual_credit' ? 'completed' : tx.status,
      balance
    };
    
    console.log('✓ Returning status response:', response);
    return res.status(200).json(response);
  } catch (err) {
    console.error('Deposit check error:', err.message);
    console.error('Stack:', err.stack);
    return res.status(500).json({ success: false, error: err.message });
  }
};
