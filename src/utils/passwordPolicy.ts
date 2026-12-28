export const MIN_PASSWORD_LENGTH = 12;

/** What is wrong with a new password, in the words the sign-up form shows. Empty when it is fine. */
export function passwordProblems(password: string): string[] {
  const problems: string[] = [];
  if (password.length < MIN_PASSWORD_LENGTH) {
    problems.push(`Password must be at least ${MIN_PASSWORD_LENGTH} characters long`);
  }
  if (!/[A-Z]/.test(password)) {
    problems.push('Password must contain at least one uppercase letter');
  }
  if (!/[a-z]/.test(password)) {
    problems.push('Password must contain at least one lowercase letter');
  }
  if (!/\d/.test(password)) problems.push('Password must contain at least one number');
  if (!/[!@#$%^&*()_+\-=[\]{};"':\\|,.<>?]/.test(password)) {
    problems.push('Password must contain at least one special character');
  }
  return problems;
}
