/**
 * Matches a route and its descendants, including both trailing-slash URL forms.
 * `routePath` must be the canonical route path without a trailing slash.
 */
const isPathWithinRoute = (pathname: string, routePath: string): boolean =>
  pathname === routePath || pathname.startsWith(`${routePath}/`);

export { isPathWithinRoute };
