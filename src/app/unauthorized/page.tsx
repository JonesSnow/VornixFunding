/**
 * VORNIX Unauthorized Access Page
 * Shown when user lacks permission for requested route
 */

import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { AlertCircle, Home, ShieldX } from 'lucide-react';

export default function UnauthorizedPage() {
  return (
    <div className="vornix-canvas min-h-screen flex items-center justify-center p-6 sm:p-12">
      <Card className="w-full max-w-sm">
        <CardHeader className="text-center">
          <div className="mx-auto mb-5 flex h-12 w-12 items-center justify-center rounded-full border border-vornix-error/30 bg-vornix-error/10">
            <ShieldX className="h-6 w-6 text-vornix-error" />
          </div>
          <CardTitle className="font-display text-2xl font-semibold text-vornix-foreground">Access Denied</CardTitle>
          <CardDescription className="mt-3 text-base text-vornix-text-secondary">
            You do not have permission to access this page.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-5">
            <p className="text-center text-sm leading-6 text-vornix-text-secondary">
              If you believe this is an error, please contact support or log in with appropriate credentials.
            </p>

            <div className="flex flex-col sm:flex-row gap-3 pt-4">
              <Button asChild variant="outline" className="w-full sm:w-auto">
                <Link href="/public/login">
                  <AlertCircle className="mr-2 h-4 w-4" />
                  Sign In
                </Link>
              </Button>

              <Button asChild variant="outline" className="w-full sm:w-auto">
                <Link href="/">
                  <Home className="mr-2 h-4 w-4" />
                  Go Home
                </Link>
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
