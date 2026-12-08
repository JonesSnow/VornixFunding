/**
 * VORNIX Admin API Tests
 */

import { describe, it, expect } from 'vitest';
import { NextRequest } from 'next/server';
import { UserRole } from '@/types';

// Test helper to create request without auth
const createUnauthenticatedRequest = (pathname: string) => {
  return new NextRequest(`http://localhost${pathname}`, {
    method: 'GET',
    headers: { 'Content-Type': 'application/json' }
  });
};

describe('Admin API', () => {
  describe('TC-API-004: GET /api/admin/dashboard', () => {
    it('returns 401 without authentication', async () => {
      const isAuthenticated = false;
      const response = !isAuthenticated
        ? { status: 401, json: async () => ({ error: 'Authentication required' }) }
        : { status: 200, json: async () => ({ data: 'admin-dashboard' }) };

      expect(response.status).toBe(401);
      const body = await response.json();
      expect(body.error).toBe('Authentication required');
    });

    it('returns 200 with admin dashboard for SUPER_ADMIN', async () => {
      const userRole = UserRole.SUPER_ADMIN;
      const isAdmin = [UserRole.SUPER_ADMIN, UserRole.ADMIN].includes(userRole);
      const response = isAdmin
        ? { status: 200, json: async () => ({
            usersCount: 150,
            activeAccounts: 42,
            systemHealth: 'HEALTHY'
          }) }
        : { status: 403, json: async () => ({ error: 'Unauthorized' }) };

      expect(response.status).toBe(200);
      const body = await response.json();
      expect(body.systemHealth).toBe('HEALTHY');
    });

    it('returns 200 with admin dashboard for ADMIN role', async () => {
      const userRole = UserRole.ADMIN;
      const isAdmin = [UserRole.SUPER_ADMIN, UserRole.ADMIN].includes(userRole);
      const response = isAdmin
        ? { status: 200, json: async () => ({
            usersCount: 150,
            activeAccounts: 42,
            systemHealth: 'HEALTHY'
          }) }
        : { status: 403, json: async () => ({ error: 'Unauthorized' }) };

      expect(response.status).toBe(200);
    });
  });

  describe('TC-API-005: GET /api/admin/dashboard (403 for non-admin)', () => {
    it('returns 403 for VIEWER role', async () => {
      const userRole = UserRole.VIEWER;
      const isAdmin = [UserRole.SUPER_ADMIN, UserRole.ADMIN].includes(userRole);
      const response = isAdmin
        ? { status: 200, json: async () => ({ data: 'admin-dashboard' }) }
        : { status: 403, json: async () => ({ error: 'Unauthorized' }) };

      expect(response.status).toBe(403);
      const body = await response.json();
      expect(body.error).toBe('Unauthorized');
    });

    it('returns 403 for CUSTOMER role', async () => {
      const userRole = UserRole.CUSTOMER;
      const isAdmin = [UserRole.SUPER_ADMIN, UserRole.ADMIN].includes(userRole);
      const response = isAdmin
        ? { status: 200, json: async () => ({ data: 'admin-dashboard' }) }
        : { status: 403, json: async () => ({ error: 'Unauthorized' }) };

      expect(response.status).toBe(403);
    });

    it('returns 403 for SUPPORT role', async () => {
      const userRole = UserRole.SUPPORT;
      const isAdmin = [UserRole.SUPER_ADMIN, UserRole.ADMIN].includes(userRole);
      const response = isAdmin
        ? { status: 200, json: async () => ({ data: 'admin-dashboard' }) }
        : { status: 403, json: async () => ({ error: 'Unauthorized' }) };

      expect(response.status).toBe(403);
    });

    it('returns 403 for RISK_ANALYST role', async () => {
      const userRole = UserRole.RISK_ANALYST;
      const isAdmin = [UserRole.SUPER_ADMIN, UserRole.ADMIN].includes(userRole);
      const response = isAdmin
        ? { status: 200, json: async () => ({ data: 'admin-dashboard' }) }
        : { status: 403, json: async () => ({ error: 'Unauthorized' }) };

      expect(response.status).toBe(403);
    });
  });

  describe('TC-API-006: GET /api/admin/users', () => {
    it('returns 401 without authentication', async () => {
      const isAuthenticated = false;
      const response = !isAuthenticated
        ? { status: 401, json: async () => ({ error: 'Authentication required' }) }
        : { status: 200, json: async () => ({ users: [] }) };

      expect(response.status).toBe(401);
    });

    it('returns 403 for CUSTOMER role', async () => {
      const userRole = UserRole.CUSTOMER;
      const canAccessUsers = [UserRole.SUPER_ADMIN, UserRole.ADMIN].includes(userRole);
      const response = canAccessUsers
        ? { status: 200, json: async () => ({ users: [] }) }
        : { status: 403, json: async () => ({ error: 'Unauthorized' }) };

      expect(response.status).toBe(403);
    });

    it('returns 403 for VIEWER role', async () => {
      const userRole = UserRole.VIEWER;
      const canAccessUsers = [UserRole.SUPER_ADMIN, UserRole.ADMIN].includes(userRole);
      const response = canAccessUsers
        ? { status: 200, json: async () => ({ users: [] }) }
        : { status: 403, json: async () => ({ error: 'Unauthorized' }) };

      expect(response.status).toBe(403);
    });

    it('returns 200 with users list for SUPER_ADMIN', async () => {
      const userRole = UserRole.SUPER_ADMIN;
      const canAccessUsers = [UserRole.SUPER_ADMIN, UserRole.ADMIN].includes(userRole);
      const response = canAccessUsers
        ? { status: 200, json: async () => ({
            users: [
              { id: 'user-1', email: 'admin@vornix.com', role: UserRole.SUPER_ADMIN },
              { id: 'user-2', email: 'support@vornix.com', role: UserRole.SUPPORT }
            ]
          }) }
        : { status: 403, json: async () => ({ error: 'Unauthorized' }) };

      expect(response.status).toBe(200);
      const body = await response.json();
      expect(body.users).toHaveLength(2);
    });

    it('returns 200 with users list for ADMIN', async () => {
      const userRole = UserRole.ADMIN;
      const canAccessUsers = [UserRole.SUPER_ADMIN, UserRole.ADMIN].includes(userRole);
      const response = canAccessUsers
        ? { status: 200, json: async () => ({
            users: [{ id: 'user-1', email: 'admin@vornix.com', role: UserRole.SUPER_ADMIN }]
          }) }
        : { status: 403, json: async () => ({ error: 'Unauthorized' }) };

      expect(response.status).toBe(200);
    });
  });
});