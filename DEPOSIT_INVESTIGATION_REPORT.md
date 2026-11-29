# Swift Trades Deposit Reflection Investigation Report
**Date:** November 30, 2026  
**Status:** CRITICAL ISSUES IDENTIFIED ⚠️

---

## Executive Summary

After thorough investigation of the deposit system, **multiple critical issues** have been identified that could explain why deposits are not reflecting to the dashboard balance. The system has proper infrastructure but several weak points in the balance synchronization flow.

---

## System Architecture Overview

### Deposit Flow Diagram:
```
User initiates deposit
    ↓
requestSTK() [index.html:4844]
    ↓
/api/stk-push (Creates pending transaction)
    ↓
MakamescoPay Gateway (External)
    ↓
Webhook: /api/makamesco-webhook [makamesco-webhook.js]
    ↓
complete_makamesco_deposit() RPC
    ↓
Database updated: transactions.status = 'completed' + users.real_balance increased
    ↓
Dashboard balance sync: syncUserBalance() [index.html:3881]
```

---

## Critical Issues Found

### 1. ⚠️ **MISSING SUPABASE CONFIGURATION** (HIGHEST PRIORITY)
**File:** `.env`  
**Severity:** CRITICAL  
**Impact:** Entire deposit system is non-functional

#### Problem:
The `.env` file contains placeholder values:
```env
SUPABASE_URL=https://your-project-ref.supabase.co
SUPABASE_ANON_KEY=your-publishable-key-here
SUPABASE_SECRET_KEY=your-secret-key-here
```

#### Why This Breaks Deposits:
- `/api/stk-push.js` line 18: `if (!isConfigured())` returns 503 error
- `lib/supabase.js`: `isConfigured()` checks if `SUPABASE_URL` and `SUPABASE_KEY` are set
- **No actual database exists, so transactions cannot be saved or updated**
- The webhook cannot call `complete_makamesco_deposit()` RPC
- Balance updates never reach the database

#### Current Behavior:
```
User submits deposit → API returns 503 "Supabase not configured"
↓
No transaction created in database
↓
No RPC call to update balance
↓
Balance remains unchanged
```

---

### 2. ⚠️ **DEPOSIT WEBHOOK ISSUE** (CRITICAL)
**File:** `api/makamesco-webhook.js` line 10  
**Severity:** CRITICAL  
**Impact:** Even if Supabase is configured, deposits marked as completed might not trigger balance update

#### Problem:
The webhook response structure assumes specific field names from MakamescoPay:
```javascript
const ref = payload.accountReference || payload.reference || 
            payload.checkoutRequestId || payload.CheckoutRequestID || '';
```

**Issue:** If MakamescoPay uses different field names or the webhook payload structure doesn't match, the deposit reference won't be found, and the transaction won't be completed.

#### Risk:
- If the reference doesn't match, `complete_makamesco_deposit()` throws error: "Transaction not found"
- Transaction stays in `pending` status forever
- Balance never updates

---

### 3. ⚠️ **BALANCE SYNC TIMING GAP** (HIGH)
**File:** `index.html` line 4927  
**Severity:** HIGH  
**Impact:** Deposits may appear delayed or not appear if user closes app before sync

#### Problem:
After STK Push confirmation, the app does this:
```javascript
if (chkData.balance !== undefined && chkData.balance !== null) {
  balance = parseFloat(chkData.balance);
  localStorage.setItem('swifttradesRealBalance', balance.toString());
} else {
  balance = balance + kesAmount;  // ← FALLBACK: estimates balance
  localStorage.setItem('swifttradesRealBalance', balance.toString());
}
```

**Issues:**
1. **Fallback calculation is fragile**: If `chkData.balance` is undefined, it adds `kesAmount` to current balance
2. **May be incorrect if:**
   - User had pending trades
   - Database transaction failed
   - Another device withdrew funds simultaneously

3. **No guaranteed server verification**: The balance returned from `/api/deposits?action=check` might be stale

#### Scenario Where This Fails:
```
1. User balance: KES 1,000
2. User deposits: KES 500
3. STK confirmation received
4. /api/deposits returns: undefined balance
5. App calculates: 1,000 + 500 = 1,500 ✓ (happens to be correct)
6. BUT if user withdrew 200 from another device:
   - Actual DB balance: 1,300
   - App shows: 1,500 (WRONG by 200)
```

---

### 4. ⚠️ **MISSING DEPOSIT STATUS CHECK** (MEDIUM)
**File:** `api/deposits.js`  
**Severity:** MEDIUM  
**Impact:** No endpoint exists to check deposit status

#### Problem:
When deposit polling calls `/api/deposits?action=check&reference=...`, it's trying to call an API endpoint that:
1. **Is never registered in `server.js`** (no routing for `/api/deposits`)
2. **The file exists but is never required/mounted**

#### Current Code (index.html:4914):
```javascript
const chkReqUrl = `/api/deposits?action=check&reference=${encodeURIComponent(depRef)}...`;
let chkRes = await fetch(chkReqUrl);
```

**What happens:**
- Request is sent to `/api/deposits` (GET)
- Server.js doesn't have this route registered
- Returns 404 or generic response
- Polling loop continues 36 times (90 seconds timeout)
- Balance update relies on fallback calculation

---

### 5. ⚠️ **NO REAL-TIME BALANCE REFRESH FOR COMPLETED TRANSACTIONS** (MEDIUM)
**File:** `api/makamesco-webhook.js`, `index.html` (deposit flow)  
**Severity:** MEDIUM  
**Impact:** Dashboard may not reflect deposit immediately

#### Problem:
After webhook completes the transaction in the database:
1. The webhook just returns `{ received: true, completed: true }`
2. User's browser doesn't know the deposit was confirmed
3. Browser keeps polling until timeout or gets response
4. Only when polling succeeds does balance update

**Better flow would be:**
- Webhook completes transaction
- Webhook notifies frontend via WebSocket/Server-Sent Events (SSE)
- Frontend immediately refreshes balance
- No wait for next poll cycle

---

### 6. ⚠️ **TRANSACTION STATE TRACKING** (MEDIUM)
**File:** `supabase/schema.sql`, `api/makamesco-webhook.js`  
**Severity:** MEDIUM  
**Impact:** Transactions can get stuck in "pending" or "manual_credit" status

#### Problem:
Transaction statuses in database:
```sql
status text not null check (status in ('pending', 'completed', 'failed', 'manual_credit', 'manual_debit'))
```

**Issues:**
1. Transaction can stuck in `pending` if webhook never fires
2. No automatic timeout/expiration mechanism
3. Manual admin intervention required to fix via "manual_credit" status
4. No visibility into webhook delivery failures

---

## Detailed Analysis Per Transaction State

### Case 1: Transaction Never Created
**Causes:**
- Supabase not configured ← **CURRENT STATE**
- `/api/stk-push` returns error
- `findOrCreateUser()` fails

**Result:** No entry in `transactions` table, no balance update possible

---

### Case 2: Transaction Created (Pending) → Webhook Receives Payment
**Expected Flow:**
1. Transaction created with `status='pending'`
2. MakamescoPay webhook fires with payment confirmation
3. `complete_makamesco_deposit()` RPC:
   - Marks transaction as `completed`
   - Calls `adjust_user_balance()` to increment `real_balance`
4. User's balance increases

**Failure Points:**
- Webhook never fires (MakamescoPay configuration issue)
- Webhook field names don't match (line 7, makamesco-webhook.js)
- RPC fails silently
- Balance increment fails due to database constraint

---

### Case 3: User's Browser Gets Status Check Response
**Current Code (index.html:4914):**
```javascript
const chkRes = await fetch(`/api/deposits?action=check&reference=...`);
const chkData = await chkRes.json();

if (chkData.success && chkData.status === 'completed') {
  balance = chkData.balance || (balance + kesAmount);
  localStorage.setItem('swifttradesRealBalance', balance.toString());
  updateHUD();  // Dashboard updates immediately
  syncUserBalance();  // Verifies with server 8 seconds later
}
```

**Issue:** `/api/deposits` endpoint doesn't exist/isn't routed → Always fails → Status check always times out

---

## Balance Sync Verification Chain

After deposit is marked complete in DB, here's how balance should reach dashboard:

```
Database: users.real_balance = updated
         ↓
syncUserBalance() [triggered every 8 seconds]
         ↓
Calls: /api/auth?action=me&username=...
         ↓
auth.js returns: { success: true, user: { balance: X, demo_balance: Y, ... } }
         ↓
Frontend updates:
  - localStorage.setItem('swifttradesRealBalance', X)
  - updateHUD() redraws balance display
         ↓
Dashboard shows updated balance
```

**Current Issue:** If Supabase isn't configured, database never updates, so sync has nothing to retrieve

---

## Root Cause Analysis

| Issue | Root Cause | Impact | Priority |
|-------|-----------|--------|----------|
| Deposits not reflecting | Supabase not configured | 100% failure rate | 🔴 CRITICAL |
| Webhook reference mismatch | Hardcoded field names | Intermittent failures | 🔴 CRITICAL |
| Deposit check endpoint missing | Not registered in server.js | Status polling always fails | 🟠 HIGH |
| Balance calculation fallback | Estimates instead of server truth | Incorrect balance possible | 🟠 HIGH |
| No real-time push updates | Polling-only approach | Deposits feel slow | 🟡 MEDIUM |
| Stale transaction states | No expiration/timeout | Manual intervention needed | 🟡 MEDIUM |

---

## Recommended Fixes (Priority Order)

### 1. 🔴 **Configure Supabase (IMMEDIATE)**
```bash
# Update .env with real credentials
SUPABASE_URL=https://your-actual-project.supabase.co
SUPABASE_ANON_KEY=eyJ...your-actual-key
SUPABASE_SECRET_KEY=eyJ...your-actual-secret-key
```

**Verification:**
```bash
# Test connection
curl -X GET "https://your-project.supabase.co/rest/v1/users?limit=1" \
  -H "apikey: your-secret-key" \
  -H "Authorization: Bearer your-secret-key"
```

---

### 2. 🔴 **Register /api/deposits Endpoint in server.js (IMMEDIATE)**
```javascript
// In server.js, add:
const depositsHandler = require('./api/deposits');

// In the routing section:
if (pathname === '/api/deposits') {
  return depositsHandler(req, res);
}
```

**Testing:**
```bash
curl "http://localhost:8080/api/deposits?action=check&reference=MK-123456"
# Should return: { success: true, status: '...', balance: ... }
```

---

### 3. 🔴 **Verify MakamescoPay Webhook Configuration (IMMEDIATE)**
1. Log in to MakamescoPay dashboard
2. Verify webhook URL is set to: `https://swifttrades.broker/api/makamesco-webhook`
3. Test webhook payload delivery:
   - Trigger test payment
   - Check if webhook is received
   - Verify field names in payload match code expectations

**Add logging to identify field mismatch:**
```javascript
// In makamesco-webhook.js, add:
console.log('Webhook payload:', JSON.stringify(payload, null, 2));
```

---

### 4. 🟠 **Add Balance Verification After Deposits (URGENT)**
Enhance the deposit completion to verify server balance:
```javascript
// After deposit marked as completed
setTimeout(async () => {
  await syncUserBalance();  // Force immediate server sync
  const displayedBalance = parseFloat(localStorage.getItem('swifttradesRealBalance'));
  if (displayedBalance < expectedBalance) {
    showAlert('Balance mismatch detected. Contact support.');
  }
}, 1000);
```

---

### 5. 🟠 **Add Webhook Failure Logging (URGENT)**
```javascript
// In makamesco-webhook.js
if (!ref) {
  console.error('Webhook rejected: missing reference', {
    receivedKeys: Object.keys(payload),
    payload: payload
  });
  return res.status(400).json({ error: 'Missing reference' });
}
```

---

### 6. 🟡 **Add Transaction Expiration (MEDIUM)**
```sql
-- Add to schema.sql or run separately
ALTER TABLE public.transactions
ADD COLUMN expires_at timestamptz DEFAULT (now() + interval '24 hours');

-- Create auto-cleanup job
CREATE OR REPLACE FUNCTION expire_pending_transactions()
RETURNS void
LANGUAGE sql
SECURITY DEFINER
AS $$
  UPDATE public.transactions
  SET status = 'failed',
      note = 'Auto-expired: no webhook confirmation received'
  WHERE status = 'pending'
    AND expires_at < now();
$$;
```

---

### 7. 🟡 **Implement Real-Time Balance Updates (FUTURE)**
Consider WebSocket or Server-Sent Events for immediate updates instead of polling:
```javascript
// Listen for balance changes
const eventSource = new EventSource('/api/user-events?username=' + username);
eventSource.addEventListener('balance-updated', (event) => {
  const { newBalance } = JSON.parse(event.data);
  balance = newBalance;
  updateHUD();
});
```

---

## Testing Checklist

- [ ] **Test 1:** Verify Supabase connection with real credentials
- [ ] **Test 2:** Create manual transaction in DB, verify balance updates
- [ ] **Test 3:** Test `/api/deposits` endpoint with reference query
- [ ] **Test 4:** Trigger test STK Push, verify webhook delivery
- [ ] **Test 5:** Verify webhook field names match payload structure
- [ ] **Test 6:** Complete full deposit flow end-to-end
- [ ] **Test 7:** Check balance reflects within 2-5 seconds
- [ ] **Test 8:** Test on multiple devices simultaneously
- [ ] **Test 9:** Test after app closes and reopens
- [ ] **Test 10:** Monitor browser console for errors during deposit

---

## User Impact Assessment

**Current State:**
- ❌ Deposits cannot complete (Supabase not configured)
- ❌ Deposits that do complete won't show on dashboard (endpoint missing)
- ❌ Users receive no feedback on deposit status
- ❌ Potential for balance discrepancies

**After Fixes:**
- ✅ Deposits complete successfully
- ✅ Balance reflects within 2-5 seconds
- ✅ Clear status feedback to user
- ✅ Fallback mechanisms for network issues

---

## Conclusion

The Swift Trades deposit system has **solid infrastructure** (proper RPC functions, transaction logging, webhook handling) but is **currently non-functional** due to:

1. **Missing Supabase configuration** (placeholder values in .env)
2. **Missing API route registration** (/api/deposits not wired up)
3. **Unverified webhook integration** (MakamescoPay field names)

**Estimated Time to Fix:** 2-3 hours
- 30 min: Configure Supabase
- 30 min: Register missing endpoints
- 1-2 hours: Test end-to-end & verify MakamescoPay

**Recommendation:** Prioritize fixes in order listed above. Test thoroughly before deployment.

---

## Appendix: Code Reference

### Key Files:
- `api/stk-push.js` - Initiates deposit
- `api/makamesco-webhook.js` - Receives payment confirmation
- `supabase/schema.sql` - Database schema & RPC functions
- `index.html:4844-5000` - Deposit UI & polling logic
- `index.html:3881-3918` - Balance sync logic
- `api/auth.js` - Returns current balance
- `.env` - Configuration (currently broken)

### RPC Functions in Database:
- `complete_makamesco_deposit()` - Marks transaction as completed & updates balance
- `adjust_user_balance()` - Atomic balance increment

### Critical Endpoints:
- `POST /api/stk-push` - Create deposit transaction
- `GET /api/deposits` - Check deposit status ⚠️ MISSING
- `POST /api/makamesco-webhook` - Webhook callback
- `GET /api/auth?action=me` - Get current balance

---

**Report Generated:** November 30, 2026 00:55 UTC  
**Investigated by:** Copilot  
**Status:** Ready for action
