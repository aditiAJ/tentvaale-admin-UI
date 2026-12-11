/**
 * The ten digits of a mobile number typed in any usual way (+91, 91 or 0 in front; spaces, dashes, brackets), or null
 * when it is not an Indian mobile number. The server's PhoneNumber rule, so the form can say so before saving.
 */
export function mobileDigits(raw: string): string | null {
  if (!/^[0-9+()\-\s]*$/.test(raw)) return null;
  let digits = raw.replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  return /^[6-9]\d{9}$/.test(digits) ? digits : null;
}

/** "98250 11111" for a ten-digit mobile number; anything else (a hired driver's phone as typed) as it is. */
export const formatPhone = (phone: string) => (/^\d{10}$/.test(phone) ? `${phone.slice(0, 5)} ${phone.slice(5)}` : phone);
