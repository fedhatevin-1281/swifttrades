# Deposit Reflection - Quick Fix Guide

## 🔴 CRITICAL: Why Deposits Aren't Reflecting

### The 3 Main Problems:

#### 1. **Supabase Not Configured** (100% System Failure)
- `.env` has placeholder values
- Database is not connected
- Transactions cannot be saved
- Balance updates never happen

**Fix:**
```bash
# Update .env with real Supabase credentials
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_ANON_KEY=your-publishable-key
SUPABASE_SECRET_KEY=your-service-role-key
```

---

#### 2. **Deposit Status Endpoint Missing** (Polling Always Fails)
- `/api/deposits` is never registered in `server.js`
- Deposit status checks return 404
- Balance never updates from server

**Fix:**
```javascript
// In server.js, add this line:
const depositsHandler = require('./api/deposits');

// In the routing section, add:
if (pathname === '/api/deposits') {
  return depositsHandler(req, res);
}
```

---

#### 3. **Webhook Configuration Unverified** (Deposits Stay Pending)
- MakamescoPay webhook URL might not be configured
- Field names in webhook payload might not match code
- Database transactions never marked as "completed"

**Fix:**
1. Log in to MakamescoPay dashboard
2. Set webhook URL: `https://swifttrades.broker/api/makamesco-webhook`
3. Test a payment to verify webhook fires
4. Check if reference field matches one of:
   - `accountReference`
   - `reference`
   - `checkoutRequestId`
   - `CheckoutRequestID`

---

## 🔧 Implementation Steps (Do In This Order)

### Step 1: Configure Supabase (15 mins)
1. Get real credentials from https://supabase.com
2. Update `.env` file with actual values
3. Test connection:
```bash
curl -X GET "https://your-project.supabase.co/rest/v1/users?limit=1" \
  -H "apikey: YOUR_SECRET_KEY" \
  -H "Authorization: Bearer YOUR_SECRET_KEY"
```
✅ Should return empty array or list of users

---

### Step 2: Register Deposit Endpoint (5 mins)
**File:** `server.js`

**Find:** The routing section (around line 150+)

**Add after other API routes:**
```javascript
if (pathname === '/api/deposits') {
  return depositsHandler(req, res);
}
```

**Add at the top of server.js (around line 25):**
```javascript
const depositsHandler = require('./api/deposits');
```

**Test:**
```bash
curl "http://localhost:8080/api/deposits?action=check&reference=MK-1234567890-5678"
```
✅ Should return: `{ success: true, status: 'not_found', ... }`

---

### Step 3: Verify MakamescoPay Webhook (10 mins)
1. Log in to MakamescoPay dashboard
2. Navigate to Settings → Webhooks/Callbacks
3. Add webhook URL: `https://swifttrades.broker/api/makamesco-webhook`
4. Set events: `payment_success`, `payment_completed`
5. Test with a small payment
6. Check server logs for webhook delivery

**Add logging to debug webhook:**
```javascript
// In api/makamesco-webhook.js, at the start of handler:
console.log('=== WEBHOOK RECEIVED ===');
console.log('Payload:', JSON.stringify(payload, null, 2));
console.log('Reference:', payload.accountReference || payload.reference || payload.checkoutRequestId);
console.log('Status:', payload.status || payload.ResultDesc);
```

---

### Step 4: Test End-to-End (20 mins)
1. Log in with test user
2. Click "Deposit"
3. Enter: Phone `254712345678`, Amount `KES 500`
4. Confirm STK Push
5. Check server logs:
   - Should see: "Sending M-Pesa STK..." ✅
   - Should see: Polling for status ✅
   - Should see: Balance update ✅
6. Verify balance increased by 500

---

## ⚠️ What Should NOT Happen

- ❌ "Supabase not configured" error
- ❌ 404 on `/api/deposits` endpoint
- ❌ Deposit stays "pending" forever
- ❌ Balance doesn't update after STK confirmation
- ❌ Webhook shows in logs but balance unchanged

---

## 🧪 Quick Test Commands

### Test Supabase Connection:
```bash
# From terminal in project directory
node -e "
const sb = require('./lib/supabase');
console.log('Supabase configured:', sb.isConfigured());
"
```

### Test Deposits API:
```bash
# Check if endpoint exists
curl -i http://localhost:8080/api/deposits?action=check&reference=test

# Should return 200, not 404
```

### Test STK Push:
```bash
# From browser console while logged in
fetch('/api/stk-push', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    username: 'testuser',
    phone: '254712345678',
    amount: 500
  })
}).then(r => r.json()).then(d => console.log(d))
```

---

## 📊 Expected Behavior After Fixes

```
Timeline:
T+0s:    User clicks "Deposit"
T+2s:    STK Prompt sent to phone
T+5s:    User enters M-Pesa PIN
T+10s:  Webhook received by server
T+11s:  Transaction marked as "completed" in DB
T+12s:  Balance updated in users table
T+13s:  Frontend polling gets status=completed
T+14s:  Balance displays on dashboard
```

**Key metric:** Deposit should reflect within **5-15 seconds** of M-Pesa confirmation

---

## 🆘 If Still Not Working

### Check these in order:

1. **Server logs show errors?**
   - Supabase connection failed
   - API routing issue
   - → Fix with Steps 1-2

2. **Webhook never received?**
   - MakamescoPay webhook URL wrong
   - MakamescoPay API credentials wrong
   - → Fix with Step 3

3. **Webhook received but balance unchanged?**
   - Database transaction lookup failed
   - Reference field names don't match
   - Adjust_user_balance RPC failed
   - → Add logging to makamesco-webhook.js

4. **Balance updates backend but frontend doesn't see it?**
   - localStorage not updated
   - syncUserBalance() not called
   - → Check browser console

---

## 📝 Fallback: Manual Credit (Temporary)

If automatic processing is broken, admins can manually credit users:

1. Go to Admin Portal (`/admin.html`)
2. Find user by username
3. Click "Manual Credit"
4. Enter amount
5. Approve

**Note:** This should only be temporary while fixing real issue.

---

## ✅ Verification Checklist

After implementing fixes, verify:

- [ ] `.env` has real Supabase credentials
- [ ] `/api/deposits` endpoint registered in server.js
- [ ] MakamescoPay webhook URL configured
- [ ] Test STK Push returns success
- [ ] Webhook logs show delivery
- [ ] Balance updates in database
- [ ] Frontend balance reflects update
- [ ] No 500/503 errors in logs
- [ ] No "undefined" values in balance
- [ ] Multiple test deposits work consistently

---

## Support Contact

If issues persist after these fixes:

1. **Check server logs:** Look for errors in `/api/stk-push`, `/api/makamesco-webhook`
2. **Verify MakamescoPay status:** Check their API docs for field name changes
3. **Database health:** Query `SELECT * FROM transactions LIMIT 10` in Supabase SQL editor
4. **Frontend issues:** Open browser DevTools → Console → Look for fetch errors

---

**Last Updated:** November 30, 2026  
**Status:** Critical - Requires immediate action
