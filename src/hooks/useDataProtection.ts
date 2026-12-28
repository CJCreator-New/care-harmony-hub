import { useCallback } from 'react';
import { dataMasking } from '@/utils/dataProtection';

// Hook for data masking
export function useDataMasking() {
  const maskData = useCallback((data: Record<string, any>, fieldsToMask?: string[]) => {
    return dataMasking.maskData(data, fieldsToMask);
  }, []);

  const containsSensitiveData = useCallback((data: Record<string, any>) => {
    return dataMasking.containsSensitiveData(data);
  }, []);

  return {
    maskData,
    containsSensitiveData,
  };
}
