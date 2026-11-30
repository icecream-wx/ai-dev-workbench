import { vuexDecorator } from 'base/utils';

const apiPrefix = '{{apiPrefix}}';

{{#each operations}}
export const {{operationId}} = vuexDecorator({
  method: '{{method}}',
  url: apiPrefix + '{{path}}',
  title: '{{summary}}',
});
{{/each}}
