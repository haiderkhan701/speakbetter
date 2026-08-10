const puppeteer = require('puppeteer');

(async () => {
  try {
    const browser = await puppeteer.launch({
      headless: true, // run headlessly
      args: [
        '--use-fake-ui-for-media-stream',
        '--use-fake-device-for-media-stream',
        '--allow-file-access-from-files'
      ]
    });
    const context = browser.defaultBrowserContext();
    await context.overridePermissions('http://localhost:4173', ['microphone']);

    const page = await browser.newPage();
    
    page.on('console', msg => console.log('PAGE LOG:', msg.text()));
    page.on('pageerror', error => console.log('PAGE ERROR:', error.message));

    console.log('Navigating to http://localhost:4173/');
    await page.goto('http://localhost:4173/', { waitUntil: 'networkidle0' });
    
    console.log('Clicking "Start a practice room"...');
    // Using page.evaluate since page.$x was removed in some puppeteer versions or doesn't work well
    const startBtnClicked = await page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const btn = btns.find(b => b.innerText.includes('Start a practice room'));
      if (btn) { btn.click(); return true; }
      return false;
    });

    if (startBtnClicked) {
       await page.waitForTimeout(500);
       
       console.log('Clicking "Enter practice room"...');
       const enterBtnClicked = await page.evaluate(() => {
         const btns = Array.from(document.querySelectorAll('button'));
         const btn = btns.find(b => b.innerText.includes('Enter practice room'));
         if (btn) { btn.click(); return true; }
         return false;
       });

       if (enterBtnClicked) {
         console.log('Entered room. Waiting 5 seconds to observe logs...');
         await page.waitForTimeout(5000);
       } else {
         console.log('Could not find "Enter practice room" button');
       }
    } else {
       console.log('Could not find "Start a practice room" button');
    }
    
    await browser.close();
  } catch (err) {
    console.error('SCRIPT ERROR:', err);
  }
})();
