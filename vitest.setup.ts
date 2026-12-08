/**
 * Vitest Setup
 */

// Minimal setup - no external testing library required
// Tests must never inherit the developer's remote database configuration.
process.env.VORNIX_MOCK_DATA = 'true';
delete process.env.DATABASE_URL;
