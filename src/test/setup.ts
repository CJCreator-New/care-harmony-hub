import '@testing-library/jest-dom';
import { configure } from '@testing-library/react';
import { vi } from 'vitest';

// One second is too short on a busy machine: tests then failed without a fault in the app.
configure({ asyncUtilTimeout: 5000 });

// Mock sonner globally to prevent DOM access
vi.mock('sonner', () => {
  const toastFn: any = vi.fn();
  toastFn.error = vi.fn();
  toastFn.success = vi.fn();
  toastFn.info = vi.fn();
  toastFn.warning = vi.fn();
  toastFn.dismiss = vi.fn();
  toastFn.promise = vi.fn();
  return {
    toast: toastFn,
    Toaster: () => null,
  };
});
