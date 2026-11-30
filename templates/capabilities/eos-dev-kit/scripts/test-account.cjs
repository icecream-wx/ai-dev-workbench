#!/usr/bin/env node
/** 开发测试平台账号配置入口；业务项目不实现账号存储能力。 */
const { main } = require('./lib/test-account-store.cjs')
main().catch(error => {
  console.error(`[test-account] ${error.message}`)
  process.exitCode = 1
})
