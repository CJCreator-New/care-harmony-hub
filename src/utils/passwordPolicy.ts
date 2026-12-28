/** The server functions that create accounts ask for the same number. */
export const MIN_PASSWORD_LENGTH = 12;

/** The rules for every new password: sign-up, join link, patient registration and reset. */
export const PASSWORD_RULES = [
  {
    label: `At least ${MIN_PASSWORD_LENGTH} characters`,
    problem: `Password must be at least ${MIN_PASSWORD_LENGTH} characters long`,
    isMet: (password: string) => password.length >= MIN_PASSWORD_LENGTH,
  },
  {
    label: 'One uppercase letter',
    problem: 'Password must contain at least one uppercase letter',
    isMet: (password: string) => /[A-Z]/.test(password),
  },
  {
    label: 'One lowercase letter',
    problem: 'Password must contain at least one lowercase letter',
    isMet: (password: string) => /[a-z]/.test(password),
  },
  {
    label: 'One number',
    problem: 'Password must contain at least one number',
    isMet: (password: string) => /\d/.test(password),
  },
  {
    label: 'One symbol, for example ! @ # -',
    problem: 'Password must contain at least one symbol, for example ! @ # -',
    isMet: (password: string) => /[!@#$%^&*()_+\-=[\]{};"':\\|,.<>?]/.test(password),
  },
];

/** What is wrong with a new password. Empty when it is fine. */
export const passwordProblems = (password: string): string[] =>
  PASSWORD_RULES.filter((rule) => !rule.isMet(password)).map((rule) => rule.problem);
