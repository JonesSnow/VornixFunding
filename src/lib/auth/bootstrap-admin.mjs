import bcrypt from 'bcryptjs';

export async function bootstrapExistingSuperAdmin({ prisma, email, password }) {
  const normalizedEmail = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail) || normalizedEmail.length > 254) {
    throw new Error('Enter a valid email address.');
  }

  return prisma.$transaction(async (tx) => {
    if (await tx.user.count({ where: { role: 'SUPER_ADMIN' } })) {
      throw new Error('A super administrator already exists. Bootstrap is one time only.');
    }

    const user = await tx.user.findUnique({
      where: { email: normalizedEmail },
      select: { id: true, email: true, password: true, emailVerified: true },
    });
    if (!user) {
      throw new Error('No account exists for this email. Register and verify it at /public/register, then rerun bootstrap.');
    }
    if (!user.emailVerified) {
      throw new Error('Verify this email through the signup flow before bootstrapping administrator access.');
    }
    if (!user.password) {
      throw new Error('This account has no password. Set one through account recovery before bootstrap.');
    }
    if (!await bcrypt.compare(password, user.password)) {
      throw new Error('The current VORNIX password did not match.');
    }

    const promoted = await tx.user.update({
      where: { id: user.id },
      data: { role: 'SUPER_ADMIN' },
      select: { id: true, email: true },
    });
    await tx.auditLog.create({
      data: {
        userId: user.id,
        actorType: 'SYSTEM',
        action: 'BOOTSTRAP_SUPER_ADMIN',
        resource: 'User',
        resourceId: user.id,
        details: { email: user.email, bootstrapMethod: 'verified_existing_account' },
      },
    });
    return promoted;
  }, { isolationLevel: 'Serializable' });
}
