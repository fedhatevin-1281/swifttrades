# MakamescoPay Webhook Configuration

## Your Webhook URL

```
https://yourdomain.com/api/makamesco-webhook
```

Replace `yourdomain.com` with your actual deployed domain.

## Setup Steps

### 1. Access MakamescoPay Dashboard
- Go to: https://makamescopay.com (or your merchant portal)
- Log in with your merchant credentials
- Navigate to **Settings** → **Webhooks** or **API Callbacks**

### 2. Configure Webhook URL
- **Webhook URL:** `https://yourdomain.com/api/makamesco-webhook`
- **Method:** POST
- **Content-Type:** application/json

### 3. Enable Required Events
Make sure these events are enabled:
- ✅ **Payment Successful** / **STK Push Confirmed** / **Payment Completed**
- ✅ **Payment Failed** / **Transaction Failed** / **Declined**
- ✅ **Payment Cancelled** / **Request Timeout** / **User Cancelled**

### 4. Test the Webhook
- Use MakamescoPay's webhook tester feature
- Send a test successful payment callback
- Verify response is `200 OK` with `{"received": true, "completed": true}`

### 5. Test with Real Payment
- Complete a small test deposit (e.g., KES 300)
- Watch server logs for webhook receipt
- Verify transaction status changes from "pending" to "completed"
- Confirm balance updated

## Webhook Payload Reference

Your webhook will receive JSON POST requests with these fields:

### For Successful Payment:
```json
{
  "status": "success",
  "success": true,
  "accountReference": "MK-1696111838323-1234",
  "mpesaReceiptNumber": "SG9PJ61WPS",
  "transactionId": "TXN-123456",
  "message": "Payment confirmed"
}
```

### For Failed Payment:
```json
{
  "status": "failed",
  "success": false,
  "accountReference": "MK-1696111838323-1234",
  "ResultDesc": "Transaction declined by user",
  "message": "Declined"
}
```

### For Cancelled/Timeout:
```json
{
  "status": "cancelled",
  "success": false,
  "accountReference": "MK-1696111838323-1234",
  "ResultDesc": "Request cancelled",
  "message": "Timeout or user cancelled"
}
```

## Status Detection Logic

The webhook automatically handles:

| Condition | Result | Action |
|-----------|--------|--------|
| `success: true` OR `status: 'success'` OR `status: 'completed'` | ✅ Successful | Mark as `completed`, credit balance |
| `success: false` OR `status: 'failed'` OR `status: 'declined'` | ❌ Failed | Mark as `failed`, no balance update |
| `status: 'cancelled'` OR `status: 'timeout'` | ⏱️ Cancelled | Mark as `failed`, no balance update |

## Webhook Response

Your server will respond with:

**On Success (200 OK):**
```json
{
  "received": true,
  "completed": true,
  "result": [...]
}
```

**On Failed (200 OK):**
```json
{
  "received": true,
  "completed": false
}
```

**On Error (4xx/5xx):**
```json
{
  "error": "Error message"
}
```

## Monitoring

### View Webhook Logs
1. Keep server running: `npm start`
2. Look for lines starting with 🔔 `MAKAMESCO WEBHOOK RECEIVED`
3. Check status shows ✅ SUCCESSFUL or ❌ FAILED

### View Transactions
1. Admin Portal → Transactions
2. Filter by status: Completed, Pending, Failed
3. Each shows webhook processing time

## Troubleshooting

### Webhook not being called
**Problem:** Transaction stays pending after payment
**Solution:**
1. Verify webhook URL in MakamescoPay is correct
2. Ensure your server is publicly accessible (not localhost)
3. Test webhook from MakamescoPay dashboard
4. Check firewall/security rules allow incoming POST

### Payment completed but balance not updated
**Problem:** Transaction shows "completed" but balance unchanged
**Solution:**
1. This shouldn't happen - check server logs for errors
2. May need manual credit from admin portal as fallback
3. Check transaction reference in Supabase

### Multiple credits for one payment
**Problem:** User balance credited twice
**Solution:**
1. This is prevented by idempotent RPC function
2. If it happens, report to developer
3. Admin can manually debit the duplicate

## Production Checklist

Before going live:
- [ ] Domain name deployed and accessible
- [ ] Webhook URL in MakamescoPay is production URL
- [ ] `.env` file has production Supabase keys
- [ ] Database backup created
- [ ] Test with small real payment (e.g., KES 300)
- [ ] Monitor logs during first 24 hours
- [ ] Admin portal accessible for manual credits if needed
- [ ] User support email configured for payment issues

## Need Help?

1. **Check logs:** `npm start` output shows webhook details
2. **Test webhook:** `node test-webhook.js`
3. **MakamescoPay support:** Contact them for webhook configuration help
4. **Developer contact:** Provide transaction reference and logs for debugging
