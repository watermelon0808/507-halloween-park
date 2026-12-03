const { chromium } = require('C:/Users/ROG/Desktop/GPT SKILL LIST/_runtimes/playwright/node_modules/playwright');
const assert = require('node:assert/strict');
const { writeFileSync } = require('node:fs');
const { join } = require('node:path');

(async () => {
  const browProof = process.argv.includes('--brows');
  const browser = await chromium.launch({ channel: 'msedge', headless: true,
    args: ['--enable-gpu', '--use-angle=d3d11', '--disable-renderer-backgrounding'] });
  const errors = [], gpuErrors = [], requests = [], samples = [];
  try {
    const page = await browser.newPage({ viewport: { width: 1536, height: 940 } });
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => {
      if (message.type() === 'error' && /SHADER_ERROR|INVALID_OPERATION/.test(message.text())) gpuErrors.push(message.text());
    });
    if (browProof) {
      await page.route(/\/editor\.js$/, async route => {
        const response = await route.fetch();
        const upstream = await response.text();
        const body = "import {prepareNeutralBrows as prepareReviewBrow} from './neutral-portrait.js';\n" +
          upstream.replace('look=prepareLook(model);',
            'window.__proofNeutralBrows?.dispose();window.__proofNeutralBrows=prepareReviewBrow(model);look=prepareLook(model);');
        await route.fulfill({ response, body });
      });
    }
    page.on('response', response => {
      if (response.url().endsWith('.glb')) requests.push({ url: response.url(), status: response.status() });
    });
    await page.goto(process.argv[2] || 'http://127.0.0.1:8991/');
    await page.getByRole('heading', { name: '游园人物定制' }).waitFor();
    for (const gender of ['male', 'female']) {
      const caption = gender === 'male' ? '男生 · 实时模型' : '女生 · 实时模型';
      await page.locator(`[data-base=${gender}]`).click();
      await page.waitForFunction(text => document.querySelector('#stage-status')?.textContent === text, caption, { timeout: 45000 });
      for (const view of ['head', 'full']) {
        await page.locator(`[data-view=${view}]`).click();
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        const browMeshes = browProof ? await page.evaluate(() => window.__proofNeutralBrows?.count) : null;
        if (browProof) assert.ok(browMeshes > 0, 'The neutral shader must be active on real brow meshes');
        const label = browProof ? '眉型试验' : '实际编辑器';
        await page.screenshot({ path: join(__dirname, 'visual', `${label}-${gender}-${view}.png`) });
        samples.push({ gender, view, status: await page.locator('#stage-status').textContent(), browMeshes });
      }
    }
    assert.deepEqual(errors, []);
    for (const requestsPerModel of requests) assert.equal(requestsPerModel.status, 200);
    assert.deepEqual(gpuErrors, []);
    const logName = browProof ? '编辑器眉型验证.json' : '编辑器中性截图核对.json';
    writeFileSync(join(__dirname,'visual',logName),JSON.stringify({samples,requests,errors,gpuErrors},null,2));
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
