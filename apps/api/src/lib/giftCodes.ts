/**
 * Gift codes (Family's Pro and Focus's plans): 12 characters from the
 * pairing alphabet (no look-alikes such as 0/O or 1/I), shown as
 * XXXX-XXXX-XXXX. Only their SHA-256 is stored.
 */
import { randomInt } from "node:crypto";
import { GIFT_CODE_LENGTH, PAIRING_ALPHABET } from "@trevana/contracts";

export function newGiftCode(): string {
  let code = "";
  for (let i = 0; i < GIFT_CODE_LENGTH; i++) {
    code += PAIRING_ALPHABET[randomInt(PAIRING_ALPHABET.length)];
  }
  return code;
}

/** "ABCD2345EFGH" → "ABCD-2345-EFGH". */
export const displayGiftCode = (code: string): string => code.match(/.{1,4}/g)?.join("-") ?? code;
