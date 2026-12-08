/**
 * VORNIX Authentication Configuration
 * Phase 1: Auth Infrastructure
 */

import NextAuth, { type DefaultSession, type NextAuthOptions } from 'next-auth';
import CredentialsProvider from 'next-auth/providers/credentials';
import bcrypt from 'bcryptjs';
import { getCurrentSessionUser, getPrisma, isDbAvailable } from '@/lib/prisma';
import { sessionCredentialTag } from '@/lib/auth/session-credential';
import { consumeRateLimit } from '@/lib/auth/rate-limit';
import { UserRole as Role } from '@/types';

// Get prisma client
const client = getPrisma();

// Extend NextAuth types
declare module 'next-auth' {
  interface Session {
    user: {
      id?: string;
      role?: Role;
    } & DefaultSession['user'];
  }
  interface User {
    role?: Role;
    credentialTag?: string;
  }
}

declare module 'next-auth/jwt' {
  interface JWT {
    role?: Role;
    credentialTag?: string;
  }
}

export const authOptions: NextAuthOptions = {
  providers: [
    CredentialsProvider({
      name: 'credentials',
      credentials: {
        email: { label: 'Email', type: 'email' },
        password: { label: 'Password', type: 'password' },
      },
      async authorize(credentials) {
        if (typeof credentials?.email !== 'string' || typeof credentials?.password !== 'string') {
          return null;
        }

        if (!client || !isDbAvailable()) return null;

        const email = credentials.email.trim().toLowerCase();
        if (!email || !credentials.password) return null;

        const rateLimit = await consumeRateLimit({ scope: 'password-sign-in', identity: email, limit: 10, windowMs: 15 * 60 * 1000 });
        if (rateLimit.status !== 'allowed') return null;

        const user = await client.user.findUnique({
          where: { email },
        });

        if (!user || !user.password) {
          return null;
        }

        const isPasswordValid = await bcrypt.compare(
          credentials.password,
          user.password
        );

        if (!isPasswordValid) {
          return null;
        }

        // Email verification happens during registration. A routine sign-in only needs
        // the password; it must never consume a code or mark an unverified user verified.
        if (!user.emailVerified) return null;

        const credentialTag = sessionCredentialTag(user.id, user.password);
        if (!credentialTag) return null;

        return {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role as Role,
          credentialTag,
        };
      },
    }),
  ],
  session: {
    strategy: 'jwt' as const,
    maxAge: 60 * 60 * 12,
  },
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.role = user.role;
        token.credentialTag = user.credentialTag;
      } else if (typeof token.sub === 'string') {
        const currentUser = await getCurrentSessionUser(token.sub, token.credentialTag);
        if (currentUser) token.role = currentUser.role;
        else if (currentUser === null) {
          delete token.sub;
          delete token.role;
          delete token.credentialTag;
        } else {
          // A transient database failure blocks access without permanently revoking the cookie.
          delete token.role;
        }
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = typeof token.sub === 'string' && token.role ? token.sub : undefined;
        session.user.role = token.role;
      }
      return session;
    },
  },
};

export const handlers = NextAuth(authOptions);
export const signIn = handlers.signIn;
export const signOut = handlers.signOut;
export const getSession = handlers.getSession;
export const getServerSession = handlers.getServerSession;
