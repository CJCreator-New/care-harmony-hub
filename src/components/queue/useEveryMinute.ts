import { useEffect, useState } from 'react';

/** Draws the caller again every minute, so that a waiting time does not stand still. */
export function useEveryMinute() {
  const [, setTick] = useState(0);
  useEffect(() => {
    const interval = setInterval(() => setTick((tick) => tick + 1), 60_000);
    return () => clearInterval(interval);
  }, []);
}
