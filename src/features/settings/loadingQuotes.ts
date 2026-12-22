/**
 * The rules for the storefront's loading quotes that the screen can check before asking the server. The server owns
 * them (it has the last word, and the limits it reports win); these keep the form honest while someone types.
 */

/** The longest a quote can be, until the server's list says otherwise. */
export const QUOTE_MAX_LENGTH = 200;
/** The most quotes a company can hold, until the server's list says otherwise. */
export const QUOTE_MAX_COUNT = 100;

/** A quote as it is stored and compared: trimmed, every run of white space one space. */
export function normaliseQuote(text: string): string {
  return text.trim().replace(/\s+/g, " ");
}

/** The words of a quote reduced to what makes two quotes "the same": normalised, case ignored. */
export function quoteKey(text: string): string {
  return normaliseQuote(text).toLowerCase();
}

/** Whether another quote (not the one being edited) already says these words. */
export function isDuplicateQuote(text: string, others: readonly { id: number; text: string }[], exceptId?: number): boolean {
  const key = quoteKey(text);
  return key !== "" && others.some((q) => q.id !== exceptId && quoteKey(q.text) === key);
}

/** "12 / 100", the quotes held against the most allowed. */
export function capacityLabel(count: number, limit: number): string {
  return `${count} / ${limit}`;
}

/** How many more quotes fit, never below zero. */
export function remainingQuotes(count: number, limit: number): number {
  return Math.max(0, limit - count);
}
