const { isConfigured, sbFetch, sbRpc } = require('../lib/supabase');

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!isConfigured()) return res.status(503).json({ error: 'Supabase not configured' });

  try {
    const payload = req.body || {};
    
    // Log webhook receipt for debugging
    console.log('=== MAKAMESCO WEBHOOK RECEIVED ===');
    console.log('Timestamp:', new Date().toISOString());
    console.log('Payload keys:', Object.keys(payload).join(', '));
    console.log('Full payload:', JSON.stringify(payload, null, 2));

    const ref = payload.accountReference || payload.reference || payload.checkoutRequestId || payload.CheckoutRequestID || '';
    const statusRaw = String(payload.status || payload.ResultDesc || '').toLowerCase();
    const isSuccess = payload.success === true || payload.ResultCode === 0 || ['completed', 'success', 'successful', 'paid'].includes(statusRaw);
    const gatewayRef = payload.mpesaReceiptNumber || payload.MpesaReceiptNumber || payload.transactionId || null;

    console.log('Extracted reference:', ref);
    console.log('Extracted status:', statusRaw);
    console.log('Is success:', isSuccess);
    console.log('Gateway ref:', gatewayRef);

    if (!ref) {
      console.error('ERROR: Missing reference in webhook payload');
      console.error('Expected one of: accountReference, reference, checkoutRequestId, CheckoutRequestID');
      console.error('Received keys:', Object.keys(payload));
      return res.status(400).json({ error: 'Missing reference in webhook payload' });
    }

    if (isSuccess) {
      console.log('Processing successful deposit...');
      try {
        const result = await sbRpc('complete_makamesco_deposit', {
          p_reference: ref,
          p_gateway_ref: gatewayRef
        });
        console.log('RPC result:', JSON.stringify(result, null, 2));
        console.log('✓ Deposit marked as completed');
        return res.status(200).json({ received: true, completed: true, result });
      } catch (rpcErr) {
        console.error('RPC Error:', rpcErr.message);
        throw rpcErr;
      }
    } else {
      console.log('Processing failed deposit...');
      await sbFetch(`transactions?or=(reference.eq.${encodeURIComponent(ref)},checkout_request_id.eq.${encodeURIComponent(ref)})`, {
        method: 'PATCH',
        body: {
          status: 'failed',
          note: `MakamescoPay callback failed: ${payload.message || payload.ResultDesc || 'Declined/Timeout'}`,
          updated_at: new Date().toISOString()
        }
      });
      console.log('✓ Transaction marked as failed');
      return res.status(200).json({ received: true, completed: false });
    }
  } catch (err) {
    console.error('WEBHOOK ERROR:', err.message);
    console.error('Stack:', err.stack);
    return res.status(500).json({ error: err.message });
  }
};
