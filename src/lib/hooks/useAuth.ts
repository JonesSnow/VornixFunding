"use client";

import { useState, useEffect } from 'react';
import { useSession, signIn, signOut } from 'next-auth/react';
import { useRouter } from 'next/navigation';

export function useAuth() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(status === 'loading');
  }, [status]);

  const login = async (credentials: { email: string; password: string }) => {
    const result = await signIn('credentials', {
      redirect: false,
      ...credentials
    });
    return result;
  };

  const register = async (data: {
    name: string;
    email: string;
    phone: string;
    password: string
  }) => {
    const res = await fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    return await res.json();
  };

  const logout = async () => {
    await signOut({ redirect: false });
    router.push('/');
  };

  return {
    user: session?.user || null,
    loading,
    isAuthenticated: !!session,
    login,
    register,
    logout
  };
}
