# Webhook Configuration & Payment Status Detection Guide

## Webhook Endpoint

**URL:** `https://yourdomain.com/api/makamesco-webhook`

This endpoint handles all payment callbacks from MakamescoPay for deposit transactions.

## Supported Payment Statuses

The webhook correctly detects and processes the following payment statuses:

### ✅ **SUCCESSFUL PAYMENTS**
- **Triggers:** `success: true`, `status: 'success'`, `status: 'completed'`, `status: 'paid'`, or `ResultCode: 0`
- **Action:** Transaction marked as `completed`, user balance updated with deposit amount
- **User Impact:** Funds immediately available for trading

### ❌ **FAILED PAYMENTS**
- **Triggers:** `success: false`, any failed status, `status: 'failed'`, or non-zero `ResultCode`
- **Action:** Transaction marked as `failed`, user notified
- **User Impact:** No funds added; user can retry or contact support

### ⏱️ **CANCELLED PAYMENTS**
- **Triggers:** `status: 'cancelled'`, `status: 'timeout'`, user cancellation
- **Action:** Transaction marked as `failed` (treated same as other failures)
- **User Impact:** No funds added; transaction recorded for audit

## Webhook Payload Examples

### Successful Payment Webhook
```json
{
  "status": "success",
  "success": true,
  "accountReference": "MK-1696111838323-1234",
  "mpesaReceiptNumber": "SG9PJ61WPS",
  "transactionId": "TXN-SUCCESS-123",
  "message": "Payment confirmed"
}
```

### Failed Payment Webhook
```json
{
  "status": "failed",
  "success": false,
  "accountReference": "MK-1696111838323-1234",
  "ResultDesc": "Transaction declined by user",
  "message": "User cancelled payment"
}
```

### Cancelled/Timeout Webhook
```json
{
  "status": "cancelled",
  "success": false,
  "accountReference": "MK-1696111838323-1234",
  "ResultDesc": "Request cancelled by user",
  "message": "Timeout - user did not respond"
}
```

## MakamescoPay Configuration

1. **Log in** to your MakamescoPay merchant dashboard
2. **Navigate** to Settings → Webhooks or Callbacks
3. **Configure** the webhook URL:
   - **URL:** `https://yourdomain.com/api/makamesco-webhook`
   - **Method:** POST
   - **Content-Type:** application/json
4. **Enable** the following events:
   - ✓ Payment Successful
   - ✓ Payment Failed
   - ✓ Payment Cancelled/Timeout
5. **Test** the webhook (see Testing section below)

## How Transaction Status is Detected

```
Payment Initiated (STK Push)
         ↓
Transaction created with status=pending
         ↓
User enters M-Pesa PIN (or cancels)
         ↓
MakamescoPay processes payment
         ↓
Webhook callback sent to /api/makamesco-webhook
         ↓
✅ SUCCESS → Status = "completed" + Balance updated
❌ FAILED  → Status = "failed" + User notified
⏱️ CANCELLED → Status = "failed" + User notified
```

## Transaction Status Tracking

Users can track their transaction status in the app:

1. **Dashboard:** Shows pending deposit count
2. **Transaction History:** Displays all transactions with status badges
3. **Deposit Status:** Real-time status updates after webhook processing

## Webhook Request Flow

1. User initiates deposit → Transaction created (pending)
2. STK Push sent to user's M-Pesa
3. User responds to M-Pesa prompt
4. Payment processed
5. MakamescoPay sends webhook POST request
6. `/api/makamesco-webhook` receives and validates:
   - ✓ Extracts reference from payload
   - ✓ Determines payment status
   - ✓ Updates transaction in database
   - ✓ Logs full details for audit

## Monitoring & Debugging

### View All Transactions
```bash
# Query transactions by status
# Supabase Console → SQL Editor
SELECT * FROM public.transactions 
WHERE status = 'pending' 
ORDER BY created_at DESC;
```

### View Webhook Logs
Check server console/logs for webhook activity:
```
=== MAKAMESCO WEBHOOK RECEIVED ===
Timestamp: 2024-01-15T10:30:45.123Z
Payload keys: status, success, accountReference, mpesaReceiptNumber
Extracted reference: MK-1696111838323-1234
Extracted status: success
Is success: true
✓ Deposit marked as completed
```

### Test Webhook Locally
```bash
npm run test:webhook
# or
node test-webhook.js
```

## Common Issues & Solutions

### Issue: Webhook not receiving callbacks
- **Solution:** Verify MakamescoPay webhook URL is correctly configured
- **Check:** `https://yourdomain.com/api/makamesco-webhook` (must be publicly accessible)
- **Test:** Use MakamescoPay dashboard webhook tester

### Issue: Transaction stuck in "pending"
- **Solution:** Check MakamescoPay transaction status in merchant dashboard
- **Action:** May need manual credit from admin portal if payment confirmed but webhook failed
- **Prevention:** Enable webhook retry in MakamescoPay settings

### Issue: Balance not updating after payment
- **Solution:** Verify webhook was received (check logs)
- **Check:** Transaction status should be "completed"
- **Action:** Contact support with transaction reference

### Issue: Duplicate credit (payment applied twice)
- **Solution:** Already prevented - `complete_makamesco_deposit()` is idempotent
- **Detail:** If webhook retries, same payment won't be credited twice

## Webhook Response Codes

| Response | Code | Meaning |
|----------|------|---------|
| `{"received": true, "completed": true}` | 200 | ✅ Payment processed successfully |
| `{"received": true, "completed": false}` | 200 | ⏳ Payment failed but recorded |
| `{"error": "Missing reference"}` | 400 | ❌ Invalid webhook payload |
| `{"error": "Supabase not configured"}` | 503 | ❌ Database connection issue |

## Production Checklist

- [ ] Webhook URL registered in MakamescoPay dashboard
- [ ] Server is running and accessible (not localhost)
- [ ] `.env` file has `SUPABASE_URL` and `SUPABASE_SECRET_KEY`
- [ ] Transactions table exists in Supabase
- [ ] `complete_makamesco_deposit()` RPC function deployed
- [ ] Admin can view transaction history
- [ ] Testing done with real MakamescoPay account
- [ ] Error alerts configured (optional)
- [ ] Logs monitored for webhook activity

## Support

For webhook issues:
1. Check server logs: `npm start` output
2. Test webhook: `node test-webhook.js`
3. Verify MakamescoPay configuration
4. Contact MakamescoPay support with transaction ID and webhook URL
