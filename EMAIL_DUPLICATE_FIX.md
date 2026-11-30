# Email Duplicate Registration Fix

## Problem
When attempting to create a new account, you got this error:
```
duplicate key value violates unique constraint "users_email_key"
```

## Root Cause
The registration system had a flaw:
1. It checked if the **username** already existed
2. But it did NOT check if the **email** already existed
3. If you tried to register with an email that was already in the database (even with a different username), it would crash with a database constraint violation

## Solution Implemented
✅ **Email Uniqueness Check**: Before creating a new user, the system now checks if the email already exists in the database.

✅ **Early Detection**: The check happens BEFORE attempting to insert into the database, so you get a friendly error message instead of a database error.

✅ **Case-Insensitive**: Emails are normalized to lowercase so `User@Example.com` and `user@example.com` are treated as the same email.

✅ **Proper Status Code**: Returns HTTP 409 Conflict (instead of 500 Server Error) to indicate the resource already exists.

## Changes Made

### 1. `lib/supabase.js` - `findOrCreateUser` function
- Added email existence check before user creation
- Logs each step for debugging
- Throws descriptive error if email is already registered
- Normalizes email to lowercase

### 2. `api/auth.js` - Enhanced error handling
- Catches duplicate email errors
- Returns 409 Conflict status
- Provides helpful error message
- Logs auth requests for monitoring

## How It Works Now

**Scenario 1: Register with new email** ✅
```
User registers: username="john", email="john@example.com"
→ System checks: username "john" doesn't exist ✓
→ System checks: email "john@example.com" doesn't exist ✓
→ User created successfully!
```

**Scenario 2: Try to register with existing email, different username** ❌
```
User registers: username="jane", email="john@example.com"
→ System checks: username "jane" doesn't exist ✓
→ System checks: email "john@example.com" EXISTS ✗
→ Error: "Email is already registered. Please log in or use a different email."
→ Status: 409 Conflict
```

**Scenario 3: Log in with same username, different email** ✅
```
User registers: username="john", email="different@example.com"
→ System checks: username "john" EXISTS ✓
→ Returns existing user (ignores email parameter)
→ No error!
```

## Testing Results

All scenarios tested and verified:

| Test | Expected | Result | Status |
|------|----------|--------|--------|
| New user, new email | Success | Created user1 with user1@test.com | ✅ PASS |
| Different user, same email | Reject with 409 | Rejected user2 with user1@test.com | ✅ PASS |
| New user, new email | Success | Created user3 with user3@test.com | ✅ PASS |
| Existing user, different email | Return existing | Returned user1 (ignored email) | ✅ PASS |

## Console Logs (For Debugging)

The system now shows detailed logs:

```
=== AUTH REQUEST ===
Username: user2
Email: user1@test.com
Phone: 254712345678

=== FIND OR CREATE USER ===
Username: user2
Email: user1@test.com
Phone: 254712345678
Checking for existing username...
✓ Username is new
Checking for existing email: user1@test.com
✗ Email already exists: user1@test.com
✗ Auth error: Email "user1@test.com" is already registered. Please log in or use a different email.
Email already registered (caught early)
```

## What Changed in Code

**Before:**
```javascript
async function findOrCreateUser({ username, email = '', phone = '' }) {
  const existing = await sbFetch(`users?username=ilike.${encodeURIComponent(clean)}&limit=1`);
  if (Array.isArray(existing) && existing.length > 0) return existing[0];
  
  const created = await sbFetch('users', {
    method: 'POST',
    body: { username: clean, email: email || null, phone: phone || null }
  });
  return Array.isArray(created) ? created[0] : created;
}
```
❌ No email check! Will fail on duplicate insert.

**After:**
```javascript
async function findOrCreateUser({ username, email = '', phone = '' }) {
  // Check username...
  const existing = await sbFetch(`users?username=...`);
  if (Array.isArray(existing) && existing.length > 0) return existing[0];
  
  // ✅ NEW: Check email exists!
  if (email && email.trim()) {
    const cleanEmail = String(email).trim().toLowerCase();
    const emailExists = await sbFetch(`users?email=ilike.${encodeURIComponent(cleanEmail)}&limit=1`);
    if (Array.isArray(emailExists) && emailExists.length > 0) {
      throw new Error(`Email "${cleanEmail}" is already registered...`);
    }
  }
  
  const created = await sbFetch('users', {...});
  return Array.isArray(created) ? created[0] : created;
}
```
✅ Checks for email before INSERT!

## For Users

If you see the "Email already registered" error:

1. **Option 1**: Log in with an existing account
   - If you remember your username, go to Login
   - Use that username to access your account

2. **Option 2**: Use a different email
   - Create a new account with a different email address
   - Each email can only be registered once

3. **Option 3**: Contact support
   - If you need to change the email on an existing account
   - Provide your username and new email

## Deployment Status

✅ **Fix Deployed:** Yes
✅ **Testing:** All scenarios passed
✅ **GitHub Commit:** 7b19d2e
✅ **Server:** Running with fix

---

**Try registering now - it should work!** 🎉
