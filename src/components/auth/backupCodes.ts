import { supabase } from '@/integrations/supabase/client';

let settingUp = false;

/**
 * True from the moment a new user confirms their authenticator until they have seen their backup
 * codes. Confirming it already opens the app, so the route guard must wait for this.
 */
export const isShowingBackupCodes = () => settingUp;
export const setShowingBackupCodes = (value: boolean) => {
  settingUp = value;
};

/** Makes ten new codes. The older ones stop working, and these cannot be read again. */
export async function createBackupCodes(): Promise<string[]> {
  const { data, error } = await supabase.functions.invoke<{ success?: boolean; codes?: string[] }>(
    'generate-backup-codes',
    { body: {} }
  );
  if (error || !data?.success || !data.codes?.length) throw new Error('No backup codes were made');
  return data.codes;
}

/** How many codes the signed-in person can still use. Null when it could not be read. */
export async function countBackupCodes(): Promise<number | null> {
  const { data, error } = await supabase.rpc('my_mfa_backup_codes_remaining');
  return error || typeof data !== 'number' ? null : data;
}
