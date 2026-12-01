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
const SUPABASE_KEY = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '';

if (!SUPABASE_URL || !SUPABASE_KEY) {
  console.error('❌ Missing Supabase configuration in .env');
  process.exit(1);
}

async function addAdminAccess(email) {
  const cleanEmail = String(email).trim().toLowerCase();
  
  console.log(`\n🔐 Adding admin access for: ${cleanEmail}\n`);

  try {
    // Check if already exists
    console.log('1️⃣  Checking if admin user already exists...');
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
    
    if (Array.isArray(existing) && existing.length > 0) {
      console.log('✓ Admin user already exists');
      console.log(`  ID: ${existing[0].id}`);
      console.log(`  Email: ${existing[0].email}`);
      console.log(`  Active: ${existing[0].is_active}`);
      
      if (!existing[0].is_active) {
        console.log('\n2️⃣  Activating admin user...');
        const updateRes = await fetch(
          `${SUPABASE_URL}/rest/v1/admin_users?id=eq.${existing[0].id}`,
          {
            method: 'PATCH',
            headers: {
              apikey: SUPABASE_KEY,
              Authorization: `Bearer ${SUPABASE_KEY}`,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({ is_active: true })
          }
        );
        
        if (updateRes.ok) {
          console.log('✓ Admin user activated successfully');
        } else {
          throw new Error(`Failed to activate: ${updateRes.status}`);
        }
      }
      return;
    }

    // Create new admin user
    console.log('✓ No existing admin user found, creating new one...\n');
    console.log('2️⃣  Creating admin user...');
    
    const createRes = await fetch(
      `${SUPABASE_URL}/rest/v1/admin_users`,
      {
        method: 'POST',
        headers: {
          apikey: SUPABASE_KEY,
          Authorization: `Bearer ${SUPABASE_KEY}`,
          'Content-Type': 'application/json',
          Prefer: 'return=representation'
        },
        body: JSON.stringify({
          email: cleanEmail,
          name: cleanEmail.split('@')[0],
          is_active: true,
          created_at: new Date().toISOString()
        })
      }
    );

    if (!createRes.ok) {
      const error = await createRes.json();
      throw new Error(`${createRes.status}: ${error.message || error.hint || JSON.stringify(error)}`);
    }

    const admin = await createRes.json();
    const adminData = Array.isArray(admin) ? admin[0] : admin;

    console.log('✅ Admin access granted successfully!\n');
    console.log('📋 Admin Details:');
    console.log(`   ID: ${adminData.id}`);
    console.log(`   Email: ${adminData.email}`);
    console.log(`   Name: ${adminData.name}`);
    console.log(`   Active: ${adminData.is_active}`);
    console.log(`   Created: ${adminData.created_at}`);
    console.log('\n✨ The user can now access the admin portal at:');
    console.log('   http://localhost:8080/admin\n');

  } catch (err) {
    console.error('❌ Error:', err.message);
    process.exit(1);
  }
}

const email = process.argv[2] || 'khojainternational@gmail.com';
addAdminAccess(email);
