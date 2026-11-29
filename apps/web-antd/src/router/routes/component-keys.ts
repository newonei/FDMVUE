// The system menu editor uses these paths as component options.
export const componentKeys = Object.keys(
  import.meta.glob([
    '../../views/**/*.vue',
    '!../../views/ai/**/*.vue',
    '!../../views/crm/**/*.vue',
    '!../../views/erp/**/*.vue',
    '!../../views/mes/**/*.vue',
    '!../../views/wms/**/*.vue',
  ]),
)
  .filter((path) => !path.includes('/modules/'))
  .map((path) => path.replace('../../views/', '/').slice(0, -'.vue'.length));
