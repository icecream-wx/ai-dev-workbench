import * as Controllers from '../actions/index.js'

export default {}

import('base/utils')
  .then(({ VuexUtil }) => VuexUtil.registerController(Controllers))
  .catch(() => {})
