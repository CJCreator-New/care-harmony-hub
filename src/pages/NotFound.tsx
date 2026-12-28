import { useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { AuthLayout } from '@/components/auth/AuthLayout';
import { Button } from '@/components/ui/button';

const NotFound = () => {
  const location = useLocation();

  useEffect(() => {
    console.error('404 Error: User attempted to access non-existent route:', location.pathname);
  }, [location.pathname]);

  return (
    <AuthLayout
      title="Page not found"
      description="The address may be mistyped, or the page has moved. Nothing was changed or lost."
    >
      {/* The smoke test finds this page by a heading that reads exactly "404". */}
      <h2 className="text-sm font-medium text-muted-foreground">404</h2>
      <p className="mt-1 break-all font-mono text-sm">{location.pathname}</p>
      <div className="mt-6 flex flex-wrap gap-2">
        <Button asChild size="lg">
          <Link to="/">Go to start page</Link>
        </Button>
        <Button size="lg" variant="outline" onClick={() => window.history.back()}>
          Go back
        </Button>
      </div>
    </AuthLayout>
  );
};

export default NotFound;
