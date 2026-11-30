import request from './api/request'

const get = url => ({ method: 'get', url })
const post = url => ({ method: 'post', url })

export const Controllers = {
  DictEntryController: {
    queryDictEntrysByCriteria: get('/api/afc/dict-entries')
  },
  DictTypeController: {
    queryDictTypesByCriteria: get('/api/afc/dict-types')
  },
  LowcodeModelController: {
    queryWithPage: post('/api/lowcode/models/actions/query-with-page')
  },
  SelectionComponentController: {
    queryOrg: get('/api/afc/selection-components/org'),
    queryOrgFullPath: get('/api/afc/selection-components/org/full-path'),
    queryChildByParentId: get('/api/afc/selection-components/child'),
    queryEmployeeByOrg: get('/api/afc/selection-components/employees')
  },
  OrgController: {
    queryOrgsByCriteria: get('/api/afc/orgs'),
    queryComplexOrgByIds: post('/api/afc/orgs/array'),
    queryOrgsByKeyword: post('/api/afc/orgs/org/keyword'),
    queryEmployeesByKeyword: post('/api/afc/orgs/org/employees/keyword'),
    queryComplexEmployeesInOrgs: post('/api/afc/orgs/org/employees'),
    queryPositionsToTree: get('/api/afc/orgs/positions/tree')
  },
  EmployeeController: {
    getFirstOrgForCurrentEmp: get('/api/afc/employees/first-org'),
    getUpperOrgForCurrentEmp: get('/api/afc/employees/upper-org'),
    queryEmployeesByTenantId: get('/api/afc/employees'),
    queryEmployeesByRoleCode: get('/api/afc/employees/role/employees'),
    queryEmployeesByIds: get('/api/afc/employees/array'),
    queryEmployeesByIdsForMobile: get('/api/afc/employees/array/mobile')
  },
  PositionController: {
    queryPositionTypes: get('/api/afc/positions/types'),
    queryPositionByIds: get('/api/afc/positions/info/ids'),
    queryEmployeesInPosition: get('/api/afc/positions/employees/positionIds')
  }
}

function appendQuery(url, query) {
  if (!query) return url
  const qs = Object.keys(query)
    .filter(k => query[k] !== null && query[k] !== undefined)
    .map(k => `${k}=${encodeURIComponent(query[k])}`)
    .join('&')
  if (!qs) return url
  return url + (url.indexOf('?') > -1 ? '&' : '?') + qs
}

export async function dispatchAction(action, params = {}) {
  if (!action || !action.url) {
    throw new Error('[standalone] dispatchAction: 非法的 controller action')
  }
  const method = String(action.method || 'get').toLowerCase()
  const url = typeof action.url === 'function' ? action.url(params) : action.url
  const query = params.params || (method === 'get' ? params : undefined)
  const payload = method === 'get' ? undefined : (params.payload !== undefined ? params.payload : params)
  try {
    const result = await request({
      url: appendQuery(url, query),
      method,
      data: payload
    })
    return {
      data: result,
      end: fn => (typeof fn === 'function' ? fn() : undefined)
    }
  } catch (e) {
    return {
      error: true,
      status: (e && e.status) || 0,
      data: (e && e.data) || null
    }
  }
}
