import { z } from "zod";

export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 128;

export const AccountPassword = z
  .string("Choose a password")
  .min(MIN_PASSWORD_LENGTH, `Use at least ${String(MIN_PASSWORD_LENGTH)} characters for your password`)
  .max(MAX_PASSWORD_LENGTH, `Keep the password to ${String(MAX_PASSWORD_LENGTH)} characters or fewer`);
