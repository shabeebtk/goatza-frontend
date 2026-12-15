/**
 * The one shape of an emailed code, for every OTP field in the app: sign-up and
 * login (AuthCard), forgot password (ForgotPasswordCard), email change
 * (ChangeEmailPage) and account deletion (DeleteAccountModal).
 *
 * EXACTLY SIX DIGITS, matching the backend's `OTP_LENGTH`
 * (utils/otp_validation.py). Kept as a STRING end to end: "004213" is a valid
 * code, and a number would drop the leading zeros.
 */

import { z } from "zod"

export const OTP_LENGTH = 6

const OTP_PATTERN = new RegExp(`^\\d{${OTP_LENGTH}}$`)

export const OTP_LENGTH_MESSAGE = `Enter the ${OTP_LENGTH}-digit code`

/**
 * The zod field. Trims first, because a code pasted from an email often brings
 * a space; anything else that is not exactly six digits is the one message.
 */
export const otpCodeField = () => z.string().trim().regex(OTP_PATTERN, OTP_LENGTH_MESSAGE)

/** The input attributes every code field shares. Spread onto `<Input>`. */
export const OTP_INPUT_PROPS = {
  type: "text",
  inputMode: "numeric",
  autoComplete: "one-time-code",
  maxLength: OTP_LENGTH,
  pattern: "[0-9]*",
} as const
