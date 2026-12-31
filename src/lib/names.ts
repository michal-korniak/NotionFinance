// Ignoring case, extra spaces and doubled letters matches names typed slightly differently, such as "Milenium" and "Millennium".
export const nameKey = (name: string) => name.trim().toLowerCase().replace(/\s+/g, ' ').replace(/(\p{L})\1+/gu, '$1');

// Accounts are named after their bank in Notion ("Bank Savings"), which would repeat it under every bank heading.
export function shortAccountName(bank: string, name: string): string {
  const prefix = `${bank.trim().toLowerCase()} `;
  return bank.trim() && name.trim().toLowerCase().startsWith(prefix) ? name.trim().slice(prefix.length).trim() : name.trim();
}
