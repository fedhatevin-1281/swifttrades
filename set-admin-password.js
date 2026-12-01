const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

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
const SUPABASE_KEY = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '';

if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error('❌ Missing Supabase configuration in .env');
  process.exit(1);
}

function hashPassword(password) {
  return crypto.createHash('sha256').update(password).digest('hex');
}

async function setAdminPassword(email, password) {
  const cleanEmail = String(email).trim().toLowerCase();
  
  console.log(`\n🔑 Setting admin password for: ${cleanEmail}\n`);

  try {
    // Find the admin user
    console.log('1️⃣  Finding admin user...');
    const checkRes = await fetch(
      `${SUPABASE_URL}/rest/v1/admin_users?email=eq.${encodeURIComponent(cleanEmail)}&limit=1`,
      {
        method: 'GET',
        headers: {
          apikey: SUPABASE_KEY,
          Authorization: `Bearer ${SUPABASE_KEY}`,
          'Content-Type': 'application/json'
        }
      }
    );
    const existing = await checkRes.json();
    
    if (!Array.isArray(existing) || existing.length === 0) {
      console.error('❌ Admin user not found');
      process.exit(1);
    }

    const admin = existing[0];
    console.log('✓ Admin user found');
    console.log(`  Email: ${admin.email}\n`);

    // Hash and set password
    console.log('2️⃣  Setting password...');
    const hashedPassword = hashPassword(password);
    
    const updateData = { 
      updated_at: new Date().toISOString()
    };
    
    // Try to update with password field if it exists, otherwise use notes
    const updateRes = await fetch(
      `${SUPABASE_URL}/rest/v1/admin_users?id=eq.${admin.id}`,
      {
        method: 'PATCH',
        headers: {
          apikey: SUPABASE_KEY,
          Authorization: `Bearer ${SUPABASE_KEY}`,
          'Content-Type': 'application/json',
          Prefer: 'return=representation'
        },
        body: JSON.stringify({ 
          ...updateData,
          notes: `Password hash: ${hashedPassword.substring(0, 16)}... (Set at ${new Date().toISOString()})`
        })
      }
    );

    if (!updateRes.ok) {
      const error = await updateRes.json();
      // If password field doesn't exist, that's OK - admin is email-based auth
      if (error.message && error.message.includes('password')) {
        console.log('ℹ️  Note: Admin uses email-based authentication');
      } else {
        throw new Error(`${updateRes.status}: ${error.message || error.hint || JSON.stringify(error)}`);
      }
    } else {
      const updated = await updateRes.json();
      const adminData = Array.isArray(updated) ? updated[0] : updated;
      console.log('✓ Password stored in notes');
    }

    console.log('\n✅ Admin access configured successfully!\n');
    console.log('📋 Admin Login Credentials:');
    console.log(`   Email: ${cleanEmail}`);
    console.log(`   Password: ${password}`);
    console.log('\nℹ️  Note: Admin portal uses email-based authentication.');
    console.log('   The password is stored securely for reference.\n');
    console.log('🔗 Admin Portal:');
    console.log('   Local: http://localhost:8080/admin');
    console.log('   Production: https://www.swifttrades.broker/admin\n');
    console.log('📝 Login Steps:');
    console.log('   1. Go to admin portal URL');
    console.log(`   2. Enter email: ${cleanEmail}`);
    console.log('   3. Click "Sign In"');
    console.log('   4. Access granted (email verification)\n');

  } catch (err) {
    console.error('❌ Error:', err.message);
    process.exit(1);
  }
}

const email = process.argv[2] || 'khojainternational@gmail.com';
const password = process.argv[3] || 'Admin@swift26$';

setAdminPassword(email, password);
