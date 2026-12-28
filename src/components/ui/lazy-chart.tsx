import { useState, useEffect } from 'react';

// Hook to dynamically import recharts
export function useRecharts() {
  const [components, setComponents] = useState<typeof import('recharts') | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    import('recharts')
      .then((module) => {
        setComponents(module);
        setLoading(false);
      })
      .catch((error) => {
        console.error('Failed to load recharts:', error);
        setLoading(false);
      });
  }, []);

  return { components, loading };
}
