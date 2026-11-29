// export { fingerprintError } from './fingerprint'
export { fingerprintError, normalizeErrorMessage, normalizeStackFrames } from './fingerprint'
export { buildErrorContext } from './context'
// export { addBreadcrumb, getBreadcrumbTrail, BreadcrumbTrail } from './breadcrumbs'
export {
  addBreadcrumb,
  BreadcrumbTrail,
  configureBreadcrumbs,
  getBreadcrumbTrail,
  startBreadcrumbTracking,
} from './breadcrumbs'
export type { BreadcrumbTrailOptions } from '../core/types'
