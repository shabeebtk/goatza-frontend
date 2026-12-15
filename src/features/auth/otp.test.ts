import { describe, expect, it } from "vitest"
import { z } from "zod"

import { OTP_INPUT_PROPS, OTP_LENGTH, OTP_LENGTH_MESSAGE, otpCodeField } from "./otp"

/**
 * The server issues six digits (utils/otp_validation.OTP_LENGTH). Every code
 * box — sign-up, forgot password, change email, delete account — reads its
 * rule from here, so a four-digit field somewhere can't come back.
 */
describe("the OTP code field", () => {
  const schema = z.object({ otp: otpCodeField() })

  it("is six digits", () => {
    expect(OTP_LENGTH).toBe(6)
    expect(OTP_LENGTH_MESSAGE).toBe("Enter the 6-digit code")
  })

  it("accepts six digits, leading zeros included, and trims a paste", () => {
    expect(schema.parse({ otp: "004213" }).otp).toBe("004213")
    expect(schema.parse({ otp: " 482913 " }).otp).toBe("482913")
  })

  it.each(["1234", "12345", "1234567", "12a456", "", "١٢٣٤٥٦"])("refuses %j", (otp) => {
    const result = schema.safeParse({ otp })
    expect(result.success).toBe(false)
    if (!result.success) expect(result.error.issues[0].message).toBe(OTP_LENGTH_MESSAGE)
  })

  it("asks the phone for the one-time-code keyboard and autofill", () => {
    expect(OTP_INPUT_PROPS).toMatchObject({
      inputMode: "numeric",
      autoComplete: "one-time-code",
      maxLength: 6,
    })
  })
})
