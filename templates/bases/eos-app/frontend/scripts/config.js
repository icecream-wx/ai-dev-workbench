const setting = require('../setting.json')
module.exports = {
  modules: [{
    name: setting['app.name'],
    apiPrefix: '/' + setting['app.name'],
    swaggerUrl: 'http://' + setting['afcenter.server'] + '/v3/api-docs/' + setting['app.name']
  }]
}
