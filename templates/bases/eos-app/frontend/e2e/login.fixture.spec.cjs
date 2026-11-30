const { test, expect } = require('@playwright/test');
const { login } = require('./login.cjs');
test('fixture 登录保存并复用登录态（非真实业务验收）', async ({ page, browser }) => {
  await page.route('http://fixture.test/**', route => route.fulfill({
    contentType: 'text/html; charset=utf-8', body: `<div id="app"><input aria-label="账号"><input aria-label="密码" type="password"><button class="login-btn" onclick="localStorage.setItem('fixture-auth','yes');location.hash='/home'">登录</button></div><script>location.hash='/login'</script>`
  }));
  await login(page, { username: 'fixture', password: 'fixture', baseUrl: 'http://fixture.test/' });
  await expect(page).toHaveURL(/#\/home$/);
  const context = await browser.newContext({ storageState: await page.context().storageState() });
  try {
    const reused = await context.newPage();
    await reused.route('http://fixture.test/**', route => route.fulfill({ body: '<main>fixture</main>' }));
    await reused.goto('http://fixture.test/');
    expect(await reused.evaluate(() => localStorage.getItem('fixture-auth'))).toBe('yes');
  } finally { await context.close(); }
});
