export { fingerprintError, normalizeErrorMessage, normalizeStackFrames } from './fingerprint'
export { buildErrorContext } from './context'
export {
  addBreadcrumb,
  BreadcrumbTrail,
  configureBreadcrumbs,
  getBreadcrumbTrail,
  startBreadcrumbTracking,
} from './breadcrumbs'
export type { BreadcrumbTrailOptions } from '../core/types'
