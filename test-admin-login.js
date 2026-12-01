const http = require('http');

const data = JSON.stringify({
  email: 'khojainternational@gmail.com',
  password: 'Admin@swift26$'
});

const options = {
  hostname: 'localhost',
  port: 8080,
  path: '/api/admin-auth',
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'Content-Length': data.length
  }
};

const req = http.request(options, (res) => {
  let responseData = '';
  res.on('data', (chunk) => { responseData += chunk; });
  res.on('end', () => {
    console.log('Status:', res.statusCode);
    console.log('Response:', responseData);
  });
});

req.on('error', (e) => {
  console.error(`Problem with request: ${e.message}`);
});

req.write(data);
req.end();
