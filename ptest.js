const puppeteer = require('puppeteer');
(async () => {
  const browser = await puppeteer.launch({ headless: "new", args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  const page = await browser.newPage();
  page.on('console', msg => console.log('PAGE LOG:', msg.text()));
  page.on('pageerror', err => console.log('PAGE ERROR:', err.toString()));
  await page.goto('http://localhost:4173');
  await new Promise(r => setTimeout(r, 2000));
  
  // Try to click the "Create a room" button or similar
  const createBtn = await page.$('button'); // Get first button (usually Create Room or Join)
  if (createBtn) {
    await createBtn.click();
  }
  
  await new Promise(r => setTimeout(r, 5000));
  await browser.close();
})();
