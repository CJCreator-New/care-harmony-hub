import { describe, it, expect, beforeAll, vi } from 'vitest';

// Crypto now lives server-side in the `phi-crypto` edge function. Mock the Supabase
// client's `functions.invoke` to perform the same AES-256-GCM round-trip locally so
// these tests continue to validate encrypt/decrypt symmetry without a key in the bundle.
vi.mock('@/integrations/supabase/client', () => {
  let cachedKey: CryptoKey | null = null;
  const getKey = async () => {
    if (cachedKey) return cachedKey;
    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode('test-only-phi-key'),
      'PBKDF2',
      false,
      ['deriveKey']
    );
    cachedKey = await crypto.subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt: new TextEncoder().encode('care-sync-salt'),
        iterations: 1000,
        hash: 'SHA-256',
      },
      keyMaterial,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
    return cachedKey;
  };
  const toB64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));
  const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

  return {
    supabase: {
      functions: {
        invoke: async (name: string, opts: { body: any }) => {
          if (name !== 'phi-crypto') return { data: null, error: new Error('unknown function') };
          const key = await getKey();
          const { action } = opts.body;
          if (action === 'encrypt') {
            const results = await Promise.all(
              (opts.body.values as string[]).map(async (value) => {
                if (!value) return { encrypted: '', iv: '', keyVersion: 'v1' };
                const iv = crypto.getRandomValues(new Uint8Array(12));
                const ct = await crypto.subtle.encrypt(
                  { name: 'AES-GCM', iv },
                  key,
                  new TextEncoder().encode(value)
                );
                return { encrypted: toB64(new Uint8Array(ct)), iv: toB64(iv), keyVersion: 'v1' };
              })
            );
            return { data: { results }, error: null };
          }
          const results = await Promise.all(
            (opts.body.items as Array<{ encrypted: string; iv: string }>).map(async (item) => {
              if (!item?.encrypted) return '';
              const pt = await crypto.subtle.decrypt(
                { name: 'AES-GCM', iv: fromB64(item.iv) },
                key,
                fromB64(item.encrypted)
              );
              return new TextDecoder().decode(pt);
            })
          );
          return { data: { results }, error: null };
        },
      },
    },
  };
});

import { FieldEncryptionService, DataMaskingService } from '@/utils/dataProtection';

describe('Data Protection Services', () => {
  let encryptionService: FieldEncryptionService;
  let maskingService: DataMaskingService;

  beforeAll(() => {
    encryptionService = new FieldEncryptionService();
    maskingService = new DataMaskingService();
  });

  describe('Field Encryption Service', () => {
    it('should encrypt and decrypt a field successfully', async () => {
      const originalValue = 'sensitive-data-123';
      const encrypted = await encryptionService.encryptField(originalValue);
      const decrypted = await encryptionService.decryptField(encrypted);

      expect(encrypted.encrypted).toBeDefined();
      expect(encrypted.iv).toBeDefined();
      expect(encrypted.keyVersion).toBe('v1');
      expect(decrypted).toBe(originalValue);
    });

    it('should handle empty values', async () => {
      const encrypted = await encryptionService.encryptField('');
      const decrypted = await encryptionService.decryptField(encrypted);

      expect(encrypted.encrypted).toBe('');
      expect(decrypted).toBe('');
    });

    it('should encrypt different values differently', async () => {
      const value1 = 'test1';
      const value2 = 'test2';

      const encrypted1 = await encryptionService.encryptField(value1);
      const encrypted2 = await encryptionService.encryptField(value2);

      expect(encrypted1.encrypted).not.toBe(encrypted2.encrypted);
      expect(encrypted1.iv).not.toBe(encrypted2.iv);
    });
  });

  describe('Data Masking Service', () => {
    it('should mask SSN correctly', () => {
      const data = { ssn: '123-45-6789' };
      const masked = maskingService.maskData(data);

      expect(masked.ssn).toBe('XXX-XX-6789');
    });

    it('should mask medical record number', () => {
      const data = { medical_record_number: 'MRN-2024-00123' };
      const masked = maskingService.maskData(data);

      expect(masked.medical_record_number).toBe('MRN-2024-0****');
    });

    it('should mask insurance ID', () => {
      const data = { insurance_id: 'INS-ABC-123456' };
      const masked = maskingService.maskData(data);

      expect(masked.insurance_id).toBe('INS-ABC-1****');
    });

    it('should mask phone number', () => {
      const data = { phone: '+1-555-012-3456' };
      const masked = maskingService.maskData(data);

      expect(masked.phone).toBe('+1-555-012-3XXX');
    });

    it('should detect sensitive data', () => {
      const sensitiveData = { ssn: '123-45-6789', name: 'John Doe' };
      const nonSensitiveData = { name: 'John Doe', department: 'cardiology' };

      expect(maskingService.containsSensitiveData(sensitiveData)).toBe(true);
      expect(maskingService.containsSensitiveData(nonSensitiveData)).toBe(false);
    });
  });

  describe('HIPAA Compliance Integration', () => {
    it('should mask data for secure logging', () => {
      const patientData = {
        id: 'patient-123',
        ssn: '123-45-6789',
        medical_record_number: 'MRN-2024-001',
        phone: '+1-555-0123',
        email: 'john.doe@email.com',
        diagnosis: 'Hypertension',
      };

      const masked = maskingService.maskData(patientData);

      expect(masked.ssn).toBe('XXX-XX-6789');
      expect(masked.medical_record_number).toBe('MRN-2024-0**');
      expect(masked.phone).toBe('+1-555-0XXX');
      expect(masked.email).toBe('john.doe@email.com'); // Email masking not implemented yet
      expect(masked.id).toBe('patient-123');
      expect(masked.diagnosis).toBe('Hypertension');
    });
  });
});
