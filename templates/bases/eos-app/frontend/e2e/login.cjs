'use strict';
// Navigation, startup and login share one bounded budget. Never diagnose a
// missing input by changing selectors before checking the application's state.
async function login(page, account, options = {}) {
  if (!account?.username || !account?.password || !account?.baseUrl) throw new Error('测试账号缺少 username/password/baseUrl');
  const timeout = options.timeout ?? 40000;
  const deadline = Date.now() + timeout;
  const remaining = () => {
    const value = deadline - Date.now();
    if (value <= 0) throw Error('应用启动或登录超时；检查页面启动状态，不重复修改登录定位器');
    return value;
  };
  await page.goto(account.baseUrl, { waitUntil: 'domcontentloaded', timeout: remaining() });
  const handle = await page.waitForFunction(({ username }) => {
    const root = document.getElementById('app');
    if (root?.textContent.includes('组件注册失败，请检查公开配置与 remote 服务。')) return 'startup-error';
    const input = document.querySelector(username);
    if (input && input.getBoundingClientRect().width > 0) return 'login';
    if (!location.hash.startsWith('#/login') && root?.children.length) return 'ready';
    return false;
  }, { username: options.username || 'input[aria-label="账号"]' }, { timeout: remaining() });
  const state = await handle.jsonValue();
  await handle.dispose();
  if (state === 'startup-error') {
    const error = Error('应用启动失败：组件未注册；检查开发编译配置和 remote 服务，不重试登录定位器');
    error.layer = 'project-runtime';
    throw error;
  }
  if (state === 'login') {
    await page.locator(options.username || 'input[aria-label="账号"]').fill(account.username, { timeout: remaining() });
    await page.locator(options.password || 'input[aria-label="密码"]').fill(account.password, { timeout: remaining() });
    await page.locator(options.submit || 'button.login-btn').click({ timeout: remaining() });
    await page.waitForFunction(() => !location.hash.startsWith('#/login'), null, { timeout: remaining() });
  }
  if (options.ready) await options.ready(page, { timeout: remaining() });
}
module.exports = { login };
