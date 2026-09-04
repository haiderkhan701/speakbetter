const selfsigned = require('selfsigned');
const fs = require('fs');

async function generateCerts() {
  const pems = await selfsigned.generate(
    [{ name: 'commonName', value: 'localhost' }],
    {
      days: 365,
      keySize: 2048,
      extensions: [{
        name: 'subjectAltName',
        altNames: [
          { type: 2, value: 'localhost' },
          { type: 7, ip: '192.168.1.13' },
          { type: 7, ip: '192.168.1.14' },
          { type: 7, ip: '192.168.1.45' },
          { type: 7, ip: '127.0.0.1' }
        ]
      }]
    }
  );

  const certData = pems.cert || pems.certificate || pems.public || '';
  const keyData = pems.private || pems.key || '';

  fs.writeFileSync('cert.pem', String(certData));
  fs.writeFileSync('key.pem', String(keyData));
  console.log('Certificates generated successfully for localhost + multiple IPs!');
}

generateCerts().catch(console.error);
