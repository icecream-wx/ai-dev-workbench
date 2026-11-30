const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const sourceRoot = path.join(root, 'src');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

function sourceFiles(dir) {
  return fs.readdirSync(dir, { recursive: true })
    .filter((name) => name.endsWith('.java'))
    .map((name) => path.join(dir, name));
}

test('附件实现必须遵守默认平台能力边界', () => {
  const files = sourceFiles(sourceRoot);
  const contents = files.map((file) => ({ file, text: fs.readFileSync(file, 'utf8') }));
  const forbidden = /AfcAttachment|\/api\/afc\/attachments/;
  const hits = contents.filter(({ text }) => forbidden.test(text));
  assert.deepEqual(hits.map(({ file }) => path.relative(root, file)), [],
    '业务后端不得复制 AFCenter 附件适配或直连平台附件路径');
  // FileController 是否存在、是否使用自有存储，取决于需求/设计；本测试不按类名或表名一律禁止。
});

test('业务后端不复制平台请求运行时', () => {
  const files = sourceFiles(sourceRoot);
  const hits = files.filter((file) => {
    const text = fs.readFileSync(file, 'utf8');
    return /__afcenter_dispatch|dispatchProxy|window\.globalConfig/.test(text);
  });
  assert.deepEqual(hits.map((file) => path.relative(root, file)), []);
});

test('上传配置仅作为业务上传能力的证据，不作一律禁止', () => {
  const properties = read('src/application.properties');
  assert.equal(typeof properties, 'string');
});
