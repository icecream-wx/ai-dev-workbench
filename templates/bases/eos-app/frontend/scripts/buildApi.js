const fs = require('fs');
const path = require('path');
const https = require('https');
const Handlebars = require('handlebars');
const config = require('./config.js');
const resolve = dir => path.resolve(__dirname, '..', dir);

function fetchJson(url) {
  return new Promise((resolve, reject) => {
    https.get(url, res => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try { resolve(JSON.parse(data)); } catch (e) { reject(e); }
      });
    }).on('error', reject);
  });
}

function generateActions(apiDoc, moduleConfig) {
  const { name, apiPrefix } = moduleConfig;
  const tags = {};
  const operations = [];

  Object.keys(apiDoc.paths || {}).forEach(pathUrl => {
    const methods = apiDoc.paths[pathUrl];
    Object.keys(methods).forEach(method => {
      const op = methods[method];
      const tag = (op.tags || ['default'])[0];
      if (!tags[tag]) tags[tag] = [];
      tags[tag].push({
        operationId: op.operationId,
        summary: op.summary || '',
        method: method.toUpperCase(),
        path: pathUrl,
        parameters: (op.parameters || []).map(p => ({
          name: p.name,
          in: p.in,
          required: p.required || false,
          type: p.schema?.type || 'string',
        })),
      });
    });
  });

  const actionsDir = resolve('src/actions');
  if (!fs.existsSync(actionsDir)) fs.mkdirSync(actionsDir, { recursive: true });

  const moduleDir = path.resolve(actionsDir, name);
  if (!fs.existsSync(moduleDir)) fs.mkdirSync(moduleDir, { recursive: true });

  const actionTpl = Handlebars.compile(fs.readFileSync(resolve('scripts/tpl/action.tpl'), 'utf-8'));
  const controllerTpl = Handlebars.compile(fs.readFileSync(resolve('scripts/tpl/controller.tpl'), 'utf-8'));
  const indexTpl = Handlebars.compile(fs.readFileSync(resolve('scripts/tpl/index.tpl'), 'utf-8'));

  const controllerNames = [];
  Object.keys(tags).forEach(tag => {
    const controllerName = tag.replace(/\s+/g, '') + 'Controller';
    controllerNames.push(controllerName);
    const content = actionTpl({
      controllerName,
      apiPrefix,
      operations: tags[tag],
    });
    fs.writeFileSync(path.resolve(moduleDir, `${controllerName}.js`), content);
  });

  fs.writeFileSync(
    path.resolve(actionsDir, 'controller.js'),
    controllerTpl({ controllers: controllerNames })
  );

  fs.writeFileSync(
    path.resolve(actionsDir, 'index.js'),
    indexTpl({ modules: [{ name, controllers: controllerNames }] })
  );

  console.log(`Generated ${controllerNames.length} controllers for module "${name}"`);
}

async function main() {
  for (const mod of config.modules) {
    try {
      console.log(`Fetching API doc from ${mod.swaggerUrl}...`);
      const apiDoc = await fetchJson(mod.swaggerUrl);
      generateActions(apiDoc, mod);
    } catch (err) {
      console.error(`Failed to generate actions for module "${mod.name}":`, err.message);
    }
  }
}

main();
