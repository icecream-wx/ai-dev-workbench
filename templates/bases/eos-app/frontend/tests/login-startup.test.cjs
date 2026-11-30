'use strict';
// Local browser fixtures only: verifies the shared login mechanism, not AFC authorization.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { chromium } = require('playwright-core');
const { login } = require('../e2e/login.cjs');
function executable() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const base = path.join(os.homedir(), 'Library/Caches/ms-playwright');
  if (fs.existsSync(base)) for (const dir of fs.readdirSync(base).filter(d => d.startsWith('chromium-'))) {
    const file = path.join(base, dir, 'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing');
    if (fs.existsSync(file)) return file;
  }
}
test('启动错误立即停止、不找登录输入；正常登录、已有登录态和未就绪有界等待', async t => {
  const browser = await chromium.launch({ executablePath: executable(), headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage();
  const account = { username: 'fixture', password: 'fixture', baseUrl: 'http://fixture.test/' };
  // Route callbacks are serialized by the driver; fixtures must be self-contained.
  await page.route('http://fixture.test/**', route => {
    const state = new URL(route.request().url()).searchParams.get('state');
    const pages = {
      startup: '<div id="app">组件注册失败，请检查公开配置与 remote 服务。</div>',
      login: `<div id="app"><input aria-label="账号"><input aria-label="密码"><button class="login-btn" onclick="location.hash='/home'">登录</button></div><script>location.hash='/login'</script>`,
      ready: '<div id="app"><main>ready</main></div><script>location.hash="/home"</script>',
      empty: '<div id="app"></div>'
    };
    return route.fulfill({ contentType: 'text/html; charset=utf-8', body: pages[state] });
  });
  let fills = 0;
  const locator = page.locator.bind(page);
  page.locator = (...args) => { fills++; return locator(...args); };
  const loginState = (state, timeout = 5000) => login(page, { ...account, baseUrl: account.baseUrl + '?state=' + state }, { timeout });
  const start = Date.now();
  await assert.rejects(loginState('startup'), error => error.layer === 'project-runtime');
  assert.equal(fills, 0);
  assert.ok(Date.now() - start < 4000, '应在登录预算耗尽前识别启动错误');
  await loginState('login');
  assert.equal(await locator('input[aria-label="账号"]').inputValue(), 'fixture');
  fills = 0;
  await loginState('ready');
  assert.equal(fills, 0);
  await assert.rejects(loginState('empty', 400), /Timeout|超时/);
  assert.equal(fills, 0);
});
