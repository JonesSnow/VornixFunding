import type { PrismaClient } from '@prisma/client';

export function bootstrapExistingSuperAdmin(input: {
  prisma: PrismaClient;
  email: string;
  password: string;
}): Promise<{ id: string; email: string }>;
