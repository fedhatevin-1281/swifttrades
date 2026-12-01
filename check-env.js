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

console.log('=== Environment Check ===\n');
console.log('ADMIN_PASSWORD from env:', process.env.ADMIN_PASSWORD);
console.log('Password length:', process.env.ADMIN_PASSWORD?.length);
console.log('\nExpected password: Admin@swift26$');
console.log('Expected length: 15');
console.log('\nMatch:', process.env.ADMIN_PASSWORD === 'Admin@swift26$' ? '✓ YES' : '✗ NO');
