export async function registerPmComponents(app) {
  try {
    const mod = await import('components/registerPc')
    const install = mod.installPcComponents || mod.default
    if (typeof install !== 'function') throw Error('components/registerPc 未导出 installPcComponents')
    await install(app)
  } catch (error) {
    console.error('[standalone] PM 注册失败', error)
    throw error
  }
}
