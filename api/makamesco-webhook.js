const { isConfigured, sbFetch, sbRpc } = require('../lib/supabase');

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!isConfigured()) return res.status(503).json({ error: 'Supabase not configured' });

  try {
    const payload = req.body || {};
    
    // Log webhook receipt for debugging
    console.log('\n' + '='.repeat(70));
    console.log('🔔 MAKAMESCO WEBHOOK RECEIVED');
    console.log('='.repeat(70));
    console.log('Timestamp:', new Date().toISOString());
    console.log('Payload keys:', Object.keys(payload).join(', '));
    console.log('Full payload:', JSON.stringify(payload, null, 2));

    // Extract reference from multiple possible fields
    const ref = payload.accountReference || payload.reference || payload.checkoutRequestId || payload.CheckoutRequestID || '';
    const statusRaw = String(payload.status || payload.ResultDesc || '').toLowerCase();
    const isSuccess = payload.success === true || payload.ResultCode === 0 || ['completed', 'success', 'successful', 'paid'].includes(statusRaw);
    const isFailed = !isSuccess && ['failed', 'decline', 'declined', 'timeout', 'cancelled', 'cancel', '1'].some(s => statusRaw.includes(s));
    const gatewayRef = payload.mpesaReceiptNumber || payload.MpesaReceiptNumber || payload.transactionId || null;
    const failureReason = payload.message || payload.ResultDesc || payload.reason || 'No reason provided';

    console.log('\n📋 EXTRACTED VALUES:');
    console.log('  Reference:', ref);
    console.log('  Raw Status:', statusRaw);
    console.log('  Is Success:', isSuccess);
    console.log('  Is Failed:', isFailed);
    console.log('  Gateway Ref:', gatewayRef);
    console.log('  Failure Reason:', failureReason);

    if (!ref) {
      console.error('\n❌ ERROR: Missing reference in webhook payload');
      console.error('Expected one of: accountReference, reference, checkoutRequestId, CheckoutRequestID');
      console.error('Received keys:', Object.keys(payload));
      return res.status(400).json({ error: 'Missing reference in webhook payload' });
    }

    if (isSuccess) {
      console.log('\n✅ PROCESSING SUCCESSFUL DEPOSIT');
      try {
        const result = await sbRpc('complete_makamesco_deposit', {
          p_reference: ref,
          p_gateway_ref: gatewayRef
        });
        
        if (result && result.length > 0) {
          const outcome = result[0];
          console.log('\n📊 DEPOSIT COMPLETION RESULT:');
          console.log('  Already Completed:', outcome.already_completed);
          console.log('  Username:', outcome.tx_username);
          console.log('  Amount:', outcome.tx_amount);
          console.log('  New Balance:', outcome.new_balance);
          console.log('✓ Deposit marked as completed');
        }
        
        console.log('\n' + '='.repeat(70) + '\n');
        return res.status(200).json({ received: true, completed: true, result });
      } catch (rpcErr) {
        console.error('\n❌ RPC Error:', rpcErr.message);
        console.log('='.repeat(70) + '\n');
        throw rpcErr;
      }
    } else if (isFailed) {
      console.log('\n❌ PROCESSING FAILED DEPOSIT');
      console.log('  Reason:', failureReason);
      
      try {
        const updateRes = await sbFetch(`transactions?or=(reference.eq.${encodeURIComponent(ref)},checkout_request_id.eq.${encodeURIComponent(ref)})`, {
          method: 'PATCH',
          body: {
            status: 'failed',
            note: `MakamescoPay payment failed: ${failureReason}`,
            updated_at: new Date().toISOString()
          }
        });
        
        console.log('✓ Transaction marked as failed');
        console.log('\n' + '='.repeat(70) + '\n');
        return res.status(200).json({ received: true, completed: false });
      } catch (updateErr) {
        console.error('\n❌ Error updating transaction:', updateErr.message);
        console.log('='.repeat(70) + '\n');
        throw updateErr;
      }
    } else {
      console.log('\n⚠️  UNKNOWN STATUS: Treating as failed');
      console.log('  Status Value:', statusRaw);
      
      try {
        await sbFetch(`transactions?or=(reference.eq.${encodeURIComponent(ref)},checkout_request_id.eq.${encodeURIComponent(ref)})`, {
          method: 'PATCH',
          body: {
            status: 'failed',
            note: `MakamescoPay unknown status: ${statusRaw} - ${failureReason}`,
            updated_at: new Date().toISOString()
          }
        });
        
        console.log('✓ Transaction marked as failed');
        console.log('\n' + '='.repeat(70) + '\n');
        return res.status(200).json({ received: true, completed: false });
      } catch (updateErr) {
        console.error('\n❌ Error updating transaction:', updateErr.message);
        console.log('='.repeat(70) + '\n');
        throw updateErr;
      }
    }
  } catch (err) {
    console.error('\n🔥 WEBHOOK CRITICAL ERROR:', err.message);
    console.error('Stack:', err.stack);
    console.log('='.repeat(70) + '\n');
    return res.status(500).json({ error: err.message });
  }
};
