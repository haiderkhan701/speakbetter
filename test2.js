const puppeteer = require('puppeteer');

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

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
    const startBtnClicked = await page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const btn = btns.find(b => b.innerText.includes('Start a practice room'));
      if (btn) { btn.click(); return true; }
      return false;
    });

    if (startBtnClicked) {
       await delay(500);
       
       console.log('Clicking "Enter practice room"...');
       const enterBtnClicked = await page.evaluate(() => {
         const btns = Array.from(document.querySelectorAll('button'));
         const btn = btns.find(b => b.innerText.includes('Enter practice room'));
         if (btn) { btn.click(); return true; }
         return false;
       });

       if (enterBtnClicked) {
         console.log('Entered room. Waiting 10 seconds to observe logs...');
         await delay(10000);
         
         // Log the DOM to see if mic is green
         const isMicOn = await page.evaluate(() => {
            const micBtn = document.getElementById('micBtn');
            return micBtn ? micBtn.className.includes('mic-on') : false;
         });
         console.log('Mic button state is-on:', isMicOn);
         
         // Log messages
         const transcriptText = await page.evaluate(() => {
            const el = document.getElementById('transcriptPane');
            return el ? el.innerText : '';
         });
         console.log('Transcript Pane Text:', transcriptText);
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
