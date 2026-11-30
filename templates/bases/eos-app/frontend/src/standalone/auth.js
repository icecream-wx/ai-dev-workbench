import Cookies from 'js-cookie'

const TOKEN_KEY = 'Admin-Token-coframe'
const USER_KEY = 'web-standalone-user'

function getCurrentIpTokenKey() {
  const { hostname, port } = window.location
  return hostname ? `token-${hostname}${port ? `-${port}` : ''}` : ''
}

export function getToken() {
  return Cookies.get(TOKEN_KEY)
}

const COOKIE_OPTS = { path: '/' }

export function setToken(token) {
  if (!token) return
  const ipKey = getCurrentIpTokenKey()
  if (ipKey) Cookies.set(ipKey, token, COOKIE_OPTS)
  Cookies.set(TOKEN_KEY, token, COOKIE_OPTS)
}

export function removeToken() {
  const ipKey = getCurrentIpTokenKey()
  if (ipKey) Cookies.remove(ipKey, COOKIE_OPTS)
  Cookies.remove(TOKEN_KEY, COOKIE_OPTS)
}

export function getUser() {
  try {
    return JSON.parse(localStorage.getItem(USER_KEY)) || null
  } catch (e) {
    return null
  }
}

export function setUser(user) {
  localStorage.setItem(USER_KEY, JSON.stringify(user || null))
}

export function removeUser() {
  localStorage.removeItem(USER_KEY)
}

export function isLoggedIn() {
  return !!getToken()
}

export function clearSession() {
  removeToken()
  removeUser()
}
