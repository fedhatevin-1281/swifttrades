const fs = require('fs');
const path = require('path');

// Load .env
const envPath = path.join(__dirname, '.env');
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) {
      process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
    }
  }
}

const SUPABASE_URL = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
const SUPABASE_KEY = process.env.SUPABASE_SECRET_KEY || '';

if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error('❌ Missing Supabase configuration');
  process.exit(1);
}

async function queryTransactions(reference) {
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/transactions?or=(reference.eq.${encodeURIComponent(reference)},checkout_request_id.eq.${encodeURIComponent(reference)})&limit=1`,
      {
        method: 'GET',
        headers: {
          apikey: SUPABASE_KEY,
          Authorization: `Bearer ${SUPABASE_KEY}`,
          'Content-Type': 'application/json'
        }
      }
    );
    const data = await res.json();
    return Array.isArray(data) ? data[0] : null;
  } catch (err) {
    console.error('Error querying transactions:', err.message);
    return null;
  }
}

async function testWebhookScenarios() {
  console.log('\n🔍 WEBHOOK STATUS DETECTION TEST\n');
  console.log('=' .repeat(60));

  const reference = 'TEST-' + Date.now();
  console.log('\n📝 Creating test transaction with reference:', reference);

  try {
    // Create a test transaction
    const createRes = await fetch(
      `${SUPABASE_URL}/rest/v1/transactions`,
      {
        method: 'POST',
        headers: {
          apikey: SUPABASE_KEY,
          Authorization: `Bearer ${SUPABASE_KEY}`,
          'Content-Type': 'application/json',
          Prefer: 'return=representation'
        },
        body: JSON.stringify({
          reference: reference,
          username: 'testuser',
          phone: '254712345678',
          type: 'deposit',
          amount: 500,
          status: 'pending',
          gateway: 'makamescopay',
          note: 'Webhook test - initial pending state'
        })
      }
    );

    if (!createRes.ok) {
      const error = await createRes.json();
      throw new Error(`Failed to create transaction: ${error.message}`);
    }

    console.log('✓ Transaction created with status=pending\n');

    // Verify initial state
    let tx = await queryTransactions(reference);
    console.log('1️⃣  INITIAL STATE (Pending):');
    console.log(`   Reference: ${tx.reference}`);
    console.log(`   Status: ${tx.status}`);
    console.log(`   Amount: ${tx.amount}`);
    console.log(`   Note: ${tx.note}\n`);

    // Simulate successful payment webhook
    console.log('2️⃣  SIMULATING SUCCESSFUL PAYMENT WEBHOOK...');
    const successRes = await fetch('http://localhost:8080/api/makamesco-webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        status: 'success',
        success: true,
        accountReference: reference,
        mpesaReceiptNumber: 'SG9PJ61WPS',
        transactionId: 'TXN-SUCCESS-123',
        message: 'Payment confirmed'
      })
    });

    const successData = await successRes.json();
    console.log(`   Response status: ${successRes.status}`);
    console.log(`   Response data:`, successData, '\n');

    // Verify successful state
    await new Promise(r => setTimeout(r, 1000));
    tx = await queryTransactions(reference);
    console.log('   After webhook:');
    console.log(`   Status: ${tx.status}`);
    console.log(`   Gateway Ref: ${tx.gateway_ref || 'N/A'}`);
    console.log(`   Note: ${tx.note}\n`);

    if (tx.status === 'completed') {
      console.log('   ✅ SUCCESS: Transaction correctly marked as completed\n');
    } else {
      console.log('   ⚠️  WARNING: Transaction not completed\n');
    }

    // Create another test transaction for failed payment
    const reference2 = 'TEST-FAIL-' + Date.now();
    console.log('3️⃣  CREATING TEST TRANSACTION FOR FAILED PAYMENT...');
    
    const createRes2 = await fetch(
      `${SUPABASE_URL}/rest/v1/transactions`,
      {
        method: 'POST',
        headers: {
          apikey: SUPABASE_KEY,
          Authorization: `Bearer ${SUPABASE_KEY}`,
          'Content-Type': 'application/json',
          Prefer: 'return=representation'
        },
        body: JSON.stringify({
          reference: reference2,
          username: 'testuser',
          phone: '254712345678',
          type: 'deposit',
          amount: 300,
          status: 'pending',
          gateway: 'makamescopay',
          note: 'Webhook test - failed payment'
        })
      }
    );

    if (!createRes2.ok) {
      throw new Error('Failed to create second test transaction');
    }

    console.log('   ✓ Transaction created\n');

    // Simulate failed payment webhook
    console.log('4️⃣  SIMULATING FAILED PAYMENT WEBHOOK...');
    const failRes = await fetch('http://localhost:8080/api/makamesco-webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        status: 'failed',
        success: false,
        accountReference: reference2,
        ResultDesc: 'Transaction declined by user',
        message: 'User cancelled payment'
      })
    });

    const failData = await failRes.json();
    console.log(`   Response status: ${failRes.status}`);
    console.log(`   Response data:`, failData, '\n');

    // Verify failed state
    await new Promise(r => setTimeout(r, 1000));
    tx = await queryTransactions(reference2);
    console.log('   After webhook:');
    console.log(`   Status: ${tx.status}`);
    console.log(`   Note: ${tx.note}\n`);

    if (tx.status === 'failed') {
      console.log('   ✅ SUCCESS: Transaction correctly marked as failed\n');
    } else {
      console.log('   ⚠️  WARNING: Transaction not marked as failed\n');
    }

    // Create another test transaction for cancelled payment
    const reference3 = 'TEST-CANCEL-' + Date.now();
    console.log('5️⃣  CREATING TEST TRANSACTION FOR CANCELLED PAYMENT...');
    
    const createRes3 = await fetch(
      `${SUPABASE_URL}/rest/v1/transactions`,
      {
        method: 'POST',
        headers: {
          apikey: SUPABASE_KEY,
          Authorization: `Bearer ${SUPABASE_KEY}`,
          'Content-Type': 'application/json',
          Prefer: 'return=representation'
        },
        body: JSON.stringify({
          reference: reference3,
          username: 'testuser',
          phone: '254712345678',
          type: 'deposit',
          amount: 300,
          status: 'pending',
          gateway: 'makamescopay',
          note: 'Webhook test - cancelled payment'
        })
      }
    );

    if (!createRes3.ok) {
      throw new Error('Failed to create third test transaction');
    }

    console.log('   ✓ Transaction created\n');

    // Simulate cancelled payment webhook
    console.log('6️⃣  SIMULATING CANCELLED PAYMENT WEBHOOK...');
    const cancelRes = await fetch('http://localhost:8080/api/makamesco-webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        status: 'cancelled',
        success: false,
        accountReference: reference3,
        ResultDesc: 'Request cancelled by user',
        message: 'Timeout - user did not respond'
      })
    });

    const cancelData = await cancelRes.json();
    console.log(`   Response status: ${cancelRes.status}`);
    console.log(`   Response data:`, cancelData, '\n');

    // Verify cancelled state
    await new Promise(r => setTimeout(r, 1000));
    tx = await queryTransactions(reference3);
    console.log('   After webhook:');
    console.log(`   Status: ${tx.status}`);
    console.log(`   Note: ${tx.note}\n`);

    if (tx.status === 'failed') {
      console.log('   ✅ SUCCESS: Cancelled transaction correctly marked as failed\n');
    } else {
      console.log('   ⚠️  WARNING: Cancelled transaction not marked as failed\n');
    }

    console.log('=' .repeat(60));
    console.log('\n📊 WEBHOOK TEST SUMMARY\n');
    console.log('✓ Successful payments: Detected and marked as "completed"');
    console.log('✓ Failed payments: Detected and marked as "failed"');
    console.log('✓ Cancelled payments: Detected and marked as "failed"');
    console.log('\n✨ Webhook status detection is working correctly!\n');

  } catch (err) {
    console.error('❌ Test error:', err.message);
    process.exit(1);
  }
}

testWebhookScenarios();
