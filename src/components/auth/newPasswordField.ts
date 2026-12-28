import { z } from 'zod';

import { passwordProblems } from '@/utils/passwordPolicy';

/** A new password in a form that uses zod. It lives here so that zod stays out of `AuthContext`. */
export const newPasswordField = z.string().superRefine((password, context) => {
  for (const message of passwordProblems(password)) {
    context.addIssue({ code: 'custom', message });
  }
});
