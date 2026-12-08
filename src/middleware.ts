/**
 * VORNIX Middleware - RBAC and Route Protection
 * Phase 1: Auth Infrastructure
 */

import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { getToken } from 'next-auth/jwt';
import { getSignInRedirectUrl } from '@/lib/auth/redirect';
import { isTrustedSameOriginMutation } from '@/lib/auth/origin';
import { UserRole } from '@/types';

const protectedRoutes = {
  admin: ['/admin', '/api/admin'],
  customer: ['/customer', '/api/customer'],
};

const rolePermissions: Record<UserRole, string[]> = {
  SUPER_ADMIN: ['/admin', '/customer', '/api'],
  ADMIN: ['/admin', '/customer', '/api'],
  SUPPORT: ['/customer', '/api/tickets', '/api/support', '/admin/support', '/api/admin/support'],
  RISK_ANALYST: ['/customer', '/admin/monitoring', '/api/violation', '/api/risk', '/api/admin/monitoring'],
  VIEWER: ['/customer', '/admin/monitoring', '/admin/logs', '/api/metrics', '/api/admin/monitoring', '/api/admin/logs'],
  CUSTOMER: ['/customer', '/api/orders', '/api/payments'],
};

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Credentials sign-in and account registration must be reachable before a session exists.
  if (pathname === '/api/auth' || pathname.startsWith('/api/auth/')) {
    return NextResponse.next();
  }

  if (pathname.startsWith('/api/admin') && !['GET', 'HEAD', 'OPTIONS'].includes(request.method) &&
      !isTrustedSameOriginMutation(request.url, request.headers.get('origin'), process.env.NEXTAUTH_URL)) {
    return NextResponse.json({ error: 'Admin changes must come from the VORNIX site' }, { status: 403 });
  }

  const token = await getToken({ req: request, secret: process.env.NEXTAUTH_SECRET });

  // Public routes - no authentication required
  const isPublicRoute = pathname.startsWith('/public') ||
                         pathname.startsWith('/api/v1/products') ||
                         pathname === '/' ||
                         pathname.startsWith('/api/health');

  if (isPublicRoute) {
    return NextResponse.next();
  }

  // Check if route requires authentication
  const requiresAuth = Object.values(protectedRoutes).some(routes =>
    routes.some(route => pathname.startsWith(route))
  );

  if (!requiresAuth) {
    return NextResponse.next();
  }

  // Require authentication for protected routes
  if (!token || typeof token.sub !== 'string' || typeof token.credentialTag !== 'string') {
    if (pathname.startsWith('/api')) {
      return NextResponse.json(
        { error: 'Authentication required' },
        { status: 401 }
      );
    }

    const signInUrl = getSignInRedirectUrl(request.url, pathname + request.nextUrl.search, process.env.NEXTAUTH_URL);
    return NextResponse.redirect(signInUrl);
  }

  // Role-based authorization for admin routes
  // Note: Middleware provides UI routing protection. Actual authorization
  // is enforced at the API layer via session-based role validation in
  // src/app/api/admin/*/route.ts and src/app/api/customer/*/route.ts
  if (pathname.startsWith('/admin') || pathname.startsWith('/api/admin')) {
    const userRole = token.role as UserRole;
    const hasAccess = rolePermissions[userRole]?.some(route =>
      pathname === route || pathname.startsWith(`${route}/`)
    );

    if (!hasAccess) {
      return NextResponse.redirect(new URL('/unauthorized', request.url));
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    '/((?!_next|favicon|robots.txt).*)',
    '/api/((?!auth).*)',
  ],
};
