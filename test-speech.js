const speech = require('@google-cloud/speech');
const path = require('path');
const fs = require('fs');

let env = {};
const envFile = fs.readFileSync(path.join(__dirname, '.env.local'), 'utf8');
envFile.split('\n').forEach((line) => {
  const match = line.match(/^([^=]+)=(.*)$/);
  if (match) env[match[1].trim()] = match[2].trim();
});

let credPath = env.GOOGLE_APPLICATION_CREDENTIALS.replace(/^"|"$/g, '');
if (!path.isAbsolute(credPath)) {
  credPath = path.join(__dirname, credPath);
}
process.env.GOOGLE_APPLICATION_CREDENTIALS = credPath;

const client = new speech.SpeechClient();
client.initialize().then(() => console.log('Speech Client initialized successfully!')).catch(e => console.error('Error initializing:', e));
