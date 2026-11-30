const { test: setup } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');
const { getAccount } = require('./account-store.cjs');
const { login } = require('./login.cjs');
setup('授权账号登录一次并保存登录态', async ({ page }) => {
  const account = getAccount(process.env.E2E_ACCOUNT);
  await login(page, account);
  const file = path.join(__dirname, '.auth/user.json');
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  // Create with restricted permissions before Playwright writes cookies/tokens.
  fs.writeFileSync(file, '', { mode: 0o600 });
  fs.chmodSync(file, 0o600);
  await page.context().storageState({ path: file });
});
