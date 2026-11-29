const { isConfigured, sbFetch, findOrCreateUser } = require('../lib/supabase');
const makamesco = require('../lib/makamesco');

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ success: false, error: 'Method not allowed' });

  const { username, phone, amount } = req.body || {};
  const cleanPhone = String(phone || '').replace(/\D/g, '');
  const kesAmount = Math.round(Number(amount || 0));

  console.log('=== STK PUSH REQUEST ===');
  console.log('Username:', username);
  console.log('Phone:', cleanPhone);
  console.log('Amount:', kesAmount);

  if (!username || !/^254[71]\d{8}$/.test(cleanPhone) || kesAmount < 300) {
    console.error('Validation failed:', { username, cleanPhone, kesAmount });
    return res.status(400).json({ success: false, error: 'Valid username, 2547XXXXXXXX phone, and minimum deposit of KES 300 are required' });
  }

  const reference = 'MK-' + Date.now() + '-' + Math.floor(1000 + Math.random() * 9000);
  console.log('Generated reference:', reference);

  if (!isConfigured()) {
    console.error('Supabase not configured');
    return res.status(503).json({ success: false, error: 'Supabase is not configured yet' });
  }

  try {
    console.log('Creating user...');
    const user = await findOrCreateUser({ username, phone: cleanPhone });
    console.log('User found/created:', { id: user.id, username: user.username });

    console.log('Creating transaction record...');
    await sbFetch('transactions', {
      method: 'POST',
      body: {
        reference,
        user_id: user.id,
        username: user.username,
        phone: cleanPhone,
        type: 'deposit',
        amount: kesAmount,
        status: 'pending',
        gateway: 'makamescopay',
        note: 'MakamescoPay STK Push initiated'
      }
    });
    console.log('✓ Transaction created with status=pending');

    try {
      console.log('Initiating MakamescoPay STK Push...');
      const gw = await makamesco.initiateStkPush({
        phoneNumber: cleanPhone,
        amount: kesAmount,
        accountReference: reference,
        transactionDesc: `Swift Trades Deposit (${user.username})`
      });
      console.log('MakamescoPay response:', JSON.stringify(gw, null, 2));

      const checkoutRequestId = gw.checkoutRequestId || gw.CheckoutRequestID || gw.transactionId || gw.reference || reference;
      console.log('Extracted checkoutRequestId:', checkoutRequestId);

      console.log('Updating transaction with checkoutRequestId...');
      await sbFetch(`transactions?reference=eq.${encodeURIComponent(reference)}`, {
        method: 'PATCH',
        body: { checkout_request_id: checkoutRequestId, updated_at: new Date().toISOString() }
      });
      console.log('✓ Transaction updated');

      console.log('✓ STK Push initiated successfully');
      return res.status(200).json({
        success: true,
        reference,
        checkoutRequestId,
        gateway: 'makamescopay'
      });
    } catch (gwErr) {
      console.error('MakamescoPay error:', gwErr.message);
      console.error('Marking transaction as failed...');
      
      // Mark failed in Supabase so admin can manually credit from Admin Portal
      await sbFetch(`transactions?reference=eq.${encodeURIComponent(reference)}`, {
        method: 'PATCH',
        body: {
          status: 'failed',
          note: `MakamescoPay error: ${gwErr.message}`,
          updated_at: new Date().toISOString()
        }
      });
      console.error('✗ Transaction marked as failed');
      return res.status(502).json({
        success: false,
        reference,
        error: gwErr.message
      });
    }
  } catch (err) {
    console.error('Fatal error in STK Push:', err.message);
    console.error('Stack:', err.stack);
    return res.status(500).json({ success: false, error: err.message });
  }
};
