import request from './request'

export function getKey() {
  return request({ url: '/api/afc/login/password/key', method: 'get', data: {}, timeout: 10000 })
}

export function login(user) {
  return request({ url: '/api/afc/login', method: 'post', data: user })
}

export function logout(token) {
  return request({ url: '/api/afc/logout', method: 'post', data: { Authorization: token } })
}

export function refreshUserObject(data) {
  return request({ url: '/api/afc/login/user-object', method: 'post', data: data || {} })
}

export function getVerifiedCode(data) {
  return request({ url: '/api/afc/validation-code', method: 'post', data })
}
