const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { transformSync } = require('@babel/core');
const { parse, compileScript, compileTemplate } = require('@vue/compiler-sfc');
const root = path.resolve(__dirname, '..');
const config = require('../build/webpack.dev');
const appName = require('../setting.json')['app.name'];

function runEntry(url) {
  let result = { next: false, ended: false };
  const middleware = config.devServer.setupMiddlewares([])[0].middleware;
  middleware({ url }, {
    writeHead(status, headers) { Object.assign(result, { status, headers }); },
    end() { result.ended = true; },
  }, () => { result.next = true; });
  return result;
}

test('开发根入口跳转到应用路径并保留查询参数', () => {
  for (const query of ['', '?debug=1']) {
    const result = runEntry('/' + query);
    assert.equal(result.status, 302);
    assert.equal(result.headers.Location, `/${appName}/${query}`);
    assert.equal(result.ended, true);
    assert.equal(result.next, false);
  }
});

test('应用资源和代理请求不被根入口重写', () => {
  for (const url of [`/${appName}/`, '/api/afc/login', '/components/remoteEntry.js']) {
    assert.equal(runEntry(url).next, true);
  }
  assert.equal(config.output.publicPath, `/${appName}/`);
  assert.equal(config.devServer.historyApiFallback.index, `/${appName}/index.html`);
});

function guardFixture({ loggedIn = false, loaded = false, fail = false } = {}) {
  const calls = [];
  const exports = {};
  const auth = { isLoggedIn: () => loggedIn, clearSession: () => calls.push('clear') };
  const menu = {
    session: { loaded },
    loadPermissions: async () => { calls.push('load'); if (fail) throw Error('test failure'); },
    resetSession: () => calls.push('reset'),
  };
  const source = fs.readFileSync(path.join(root, 'src/standalone/guard.js'), 'utf8');
  const { code } = transformSync(source, {
    babelrc: false, configFile: false,
    presets: [['@babel/preset-env', { targets: { node: 'current' }, modules: 'commonjs' }]],
  });
  vm.runInNewContext(code, {
    exports, document: {}, console: { error() {} },
    require(id) {
      if (id === './auth') return auth;
      if (id === './menu') return menu;
      if (id.endsWith('.vue')) return {};
      throw Error(`Unexpected import: ${id}`);
    },
  });
  let guard;
  exports.setupRouterGuard({ beforeEach(fn) { guard = fn; } });
  return { guard, calls };
}

const route = { path: '/index', fullPath: '/index?tab=1', query: { tab: '1' }, hash: '', meta: {} };

test('未登录允许登录页，保护页面保留回跳地址', async () => {
  const { guard, calls } = guardFixture();
  assert.equal(await guard({ path: '/login' }), true);
  const result = await guard(route);
  assert.equal(result.path, '/login');
  assert.equal(result.query.redirect, route.fullPath);
  assert.deepEqual(calls, []);
});

test('已登录首次加载权限，已加载时直接放行', async () => {
  const fresh = guardFixture({ loggedIn: true });
  assert.equal((await fresh.guard(route)).replace, true);
  assert.deepEqual(fresh.calls, ['load']);
  const ready = guardFixture({ loggedIn: true, loaded: true });
  assert.equal(await ready.guard(route), true);
  assert.equal((await ready.guard({ path: '/login' })).path, '/');
  assert.deepEqual(ready.calls, []);
});

test('权限加载失败清理会话并返回登录页', async () => {
  const { guard, calls } = guardFixture({ loggedIn: true, fail: true });
  assert.equal((await guard(route)).path, '/login');
  assert.deepEqual(calls, ['load', 'reset', 'clear']);
});

test('登录页脚本与模板可以编译', () => {
  const filename = path.join(root, 'src/standalone/views/LoginView.vue');
  const { descriptor, errors } = parse(fs.readFileSync(filename, 'utf8'), { filename });
  assert.deepEqual(errors, []);
  const script = compileScript(descriptor, { id: 'standalone-login-test' });
  const template = compileTemplate({
    source: descriptor.template.content, filename, id: 'standalone-login-test',
    compilerOptions: { bindingMetadata: script.bindings },
  });
  assert.deepEqual(template.errors, []);
});

test('基座不包含演示/业务页面', () => {
  for (const relative of [
    'src/views/dev/EffectProbeDashboard.vue',
    'examples/EffectProbeDashboard.vue',
    'src/views/config/BusinessOwnerConfig.vue',
    'src/views/dev/PmSelectors.vue'
  ]) {
    assert.equal(fs.existsSync(path.join(root, relative)), false, `基座不应包含 ${relative}`);
  }
});

function requestFixture(fetchImpl) {
  const exports = {};
  const source = fs.readFileSync(path.join(root, 'src/standalone/api/request.js'), 'utf8');
  const { code } = transformSync(source, {
    babelrc: false, configFile: false,
    presets: [['@babel/preset-env', { targets: { node: 'current' }, modules: 'commonjs' }]],
  });
  vm.runInNewContext(code, {
    exports, fetch: fetchImpl, AbortController, setTimeout, clearTimeout,
    require(id) {
      if (id === 'js-cookie') return { get() {} };
      if (id === 'md5') return value => value;
      if (id === '../auth') return { getToken() {}, getUser() {}, setToken() {} };
      throw Error(`Unexpected import: ${id}`);
    },
  });
  return exports;
}

test('请求超时覆盖等待响应头和读取响应体两个阶段', async () => {
  for (const bodyPhase of [false, true]) {
    const api = requestFixture(async (url, { signal }) => {
      const pending = () => new Promise((resolve, reject) => {
        signal.addEventListener('abort', () => reject(Error('aborted')), { once: true });
      });
      if (!bodyPhase) return pending();
      return { text: pending };
    });
    await assert.rejects(api.default({ url: '/test', timeout: 15 }), err =>
      err.status === 0 && err.data.message.includes('请求超时'));
  }
});

test('401保留服务错误并调用未授权处理', async () => {
  let called = false;
  const api = requestFixture(async () => ({
    status: 401, ok: false, text: async () => '{"message":"expired"}',
  }));
  api.setUnauthorizedHandler(() => { called = true; });
  await assert.rejects(api.default({ url: '/test' }), err =>
    err.status === 401 && err.data.message === 'expired');
  assert.equal(called, true);
});


test('开发代理读取本地配置，AFC 平台、业务接口与组件服务独立', () => {
  const setting = require('../setting.json');
  const components = config.devServer.proxy.find(rule => rule.context === '/components');
  const expected = new URL(process.env.COMPONENTS_CLIENT_URL || setting['components.client.url']);
  assert.equal(components.target, expected.origin);
  assert.equal(components.pathRewrite('/components/remoteEntry.js'), expected.pathname + expected.search);
  for (const prefix of ['/api/afc', '/afc']) {
    assert.equal(config.devServer.proxy.find(rule => rule.context === prefix).target,
      process.env.AFCENTER_GATEWAY || setting['afcenter.gateway']);
  }
  assert.equal(config.devServer.proxy.find(rule => rule.context === '/api').target,
    process.env.BACKEND_URL || 'http://127.0.0.1:8081');
});

test('环境变量覆盖服务地址并保留组件入口和 chunk 路径', () => {
  const { execFileSync } = require('node:child_process');
  const output = execFileSync(process.execPath, ['-e', `
    const config = require('./build/webpack.dev');
    const proxy = config.devServer.proxy.find(rule => rule.context === '/components');
    console.log(JSON.stringify({
      target: proxy.target,
      entry: proxy.pathRewrite('/components/remoteEntry.js'),
      query: proxy.pathRewrite('/components/remoteEntry.js?debug=1'),
      chunk: proxy.pathRewrite('/components/static/chunk.js?v=2'),
      gateway: config.devServer.proxy.find(rule => rule.context === '/api/afc').target,
      backend: config.devServer.proxy.find(rule => rule.context === '/api').target,
    }));
  `], {
    cwd: root, encoding: 'utf8',
    env: { ...process.env, COMPONENTS_CLIENT_URL: 'http://localhost:19082/pm/entry.js?v=1', AFCENTER_GATEWAY: 'http://localhost:19083', BACKEND_URL: 'http://localhost:19084' },
  });
  assert.deepEqual(JSON.parse(output), {
    target: 'http://localhost:19082', entry: '/pm/entry.js?v=1',
    query: '/pm/entry.js?debug=1', chunk: '/pm/static/chunk.js?v=2',
    gateway: 'http://localhost:19083', backend: 'http://localhost:19084',
  });
});
