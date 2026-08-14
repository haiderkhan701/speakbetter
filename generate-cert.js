const selfsigned = require('selfsigned');
const fs = require('fs');

const attrs = [{ name: 'commonName', value: '192.168.1.14' }];
const pems = selfsigned.generate(attrs, { days: 365, keySize: 2048 });

fs.writeFileSync('cert.pem', pems.cert);
fs.writeFileSync('key.pem', pems.private);
console.log('Certificates generated successfully.');
