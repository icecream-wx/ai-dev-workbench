const { 'app.name': name } = require('./setting.json')

module.exports = {
  apps: [{
    name,
    script: 'npm',
    args: 'run dev',
    cwd: __dirname,
    watch: false,
    env: {
      NODE_ENV: 'development',
    },
  }],
}
