<template>
  <div class="login-page">
    <el-card class="login-card" shadow="always">
      <div class="login-title">{{ appName }}</div>
      <div class="login-subtitle">请使用 AFCenter 账号登录</div>
      <el-form ref="formRef" :model="form" :rules="rules" @keyup.enter="handleLogin">
        <el-form-item prop="code">
          <el-input v-model="form.code" aria-label="账号" autocomplete="username" placeholder="账号" :prefix-icon="User" clearable />
        </el-form-item>
        <el-form-item prop="password">
          <el-input
            v-model="form.password"
            type="password"
            aria-label="密码"
            autocomplete="current-password"
            placeholder="密码"
            :prefix-icon="Lock"
            show-password
          />
        </el-form-item>
        <el-form-item v-if="showVerify" prop="verifyCode">
          <div class="verify-row">
            <el-input v-model="form.verifyCode" placeholder="验证码" clearable />
            <img
              v-if="verifyImg"
              :src="verifyImg"
              class="verify-img"
              title="点击刷新"
              @click="getVerifyCode"
            />
          </div>
        </el-form-item>
        <el-form-item>
          <el-button type="primary" class="login-btn" :loading="loading" @click="handleLogin">
            {{ loading ? loginStatus : '登 录' }}
          </el-button>
        </el-form-item>
      </el-form>
    </el-card>
  </div>
</template>

<script setup>
import { computed, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { User, Lock } from '@element-plus/icons-vue'
import JSEncrypt from 'jsencrypt'
import { getKey, login, getVerifiedCode } from '../api/authApi'
import { setToken, setUser, clearSession } from '../auth'
import { loadPermissions, resetSession } from '../menu'

const appName = __APP_NAME__
const route = useRoute()
const router = useRouter()

const formRef = ref(null)
const loading = ref(false)
const loginStatus = ref('正在连接认证服务…')
const showVerify = ref(false)
const verifyKey = ref('')
const verifyImg = ref('')

const form = reactive({
  code: '',
  password: '',
  verifyCode: ''
})

const rules = computed(() => {
  const base = {
    code: [{ required: true, message: '请输入账号', trigger: 'blur' }],
    password: [{ required: true, message: '请输入密码', trigger: 'blur' }]
  }
  if (showVerify.value) {
    base.verifyCode = [{ required: true, message: '请输入验证码', trigger: 'blur' }]
  }
  return base
})

function rsaEncrypt(publicKey, password) {
  const encrypt = new JSEncrypt()
  encrypt.setPublicKey(publicKey)
  const encrypted = encrypt.encrypt(password)
  return encrypted === false ? '' : encrypted
}

function safeRedirectPath(raw) {
  const p = String(raw || '')
  if (!p) return '/index'
  if (!p.startsWith('/') || p.startsWith('//') || p.split(/[?#]/)[0] === '/login') return '/index'
  return p
}

async function getVerifyCode() {
  if (!form.code) {
    ElMessage.warning('请先输入账号')
    return
  }
  try {
    const res = await getVerifiedCode({ userCode: form.code })
    verifyKey.value = (res && res.key) || ''
    verifyImg.value = (res && res.data) || ''
  } catch (e) {
    ElMessage.error((e && e.data && e.data.message) || '获取验证码失败')
  }
}

async function handleLogin() {
  if (loading.value) return
  const valid = await formRef.value.validate().catch(() => false)
  if (!valid) return
  loading.value = true
  loginStatus.value = '正在连接认证服务…'
  try {
    let keyRes = null
    try {
      keyRes = await getKey()
    } catch (e) {
      throw { data: { message: (e && e.data && e.data.message) || '无法连接认证服务，请检查网络或联系管理员' } }
    }
    let password = form.password
    if (keyRes && keyRes.type === 'RSA' && keyRes.data) {
      password = rsaEncrypt(keyRes.data, form.password)
      if (!password) {
        throw { data: { message: '密码加密失败，请刷新页面重试' } }
      }
    } else if (keyRes && keyRes.type === 'SM2') {
      throw { data: { message: '当前服务要求 SM2 加密，尚未配置支持，已取消登录' } }
    }
    const payload = { user: { code: form.code, password } }
    if (showVerify.value) {
      payload.verifyCode = form.verifyCode
      payload.verifyKey = verifyKey.value
    }
    loginStatus.value = '正在验证账号…'
    const res = await login(payload)
    if (!res || !res.uniqueId) {
      throw { data: { message: '登录响应缺少 uniqueId' } }
    }
    setToken(res.uniqueId)
    setUser(Object.assign({}, res, { code: form.code }))
    loginStatus.value = '正在加载用户和权限…'
    await loadPermissions(router)
    ElMessage.success('登录成功')
    router.replace(safeRedirectPath(route.query.redirect))
  } catch (e) {
    clearSession()
    resetSession()
    const errorCode = e && e.data && e.data.errorCode
    if (errorCode === '100301' || errorCode === '100308') {
      showVerify.value = true
      getVerifyCode()
    }
    ElMessage.error((e && e.data && e.data.message) || '登录失败')
  } finally {
    loading.value = false
  }
}
</script>

<style lang="scss" scoped>
.login-page {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 100vh;
  background: linear-gradient(135deg, #1f2d3d 0%, #2b4a6f 50%, #3a7bd5 100%);
}

.login-card {
  width: min(400px, calc(100vw - 48px));
  border-radius: 8px;
}

.login-title {
  margin-bottom: 8px;
  font-size: 22px;
  font-weight: 600;
  color: #303133;
  text-align: center;
}

.login-subtitle {
  margin-bottom: 24px;
  font-size: 13px;
  color: #909399;
  text-align: center;
}

.login-btn {
  width: 100%;
}

.verify-row {
  display: flex;
  align-items: center;
  width: 100%;
  gap: 8px;

  .el-input {
    flex: 1;
  }
}

.verify-img {
  height: 40px;
  cursor: pointer;
  border-radius: 4px;
}
</style>
