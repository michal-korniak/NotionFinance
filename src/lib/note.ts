import { parseAmount } from './amount';

export interface NotePart {
  label: string;
  amount: number;
  detail: string;
}

// Notes of summary rows list what they add up, like "Shops 100,50 zł (bakery 20 zł), restaurants 50 zł". Anything else, such as "10 h × 10,50 zł", is null and shown as plain text.
export function parseNoteParts(note: string): NotePart[] | null {
  const parts = note.split(/,\s+(?![^(]*\))/).map((part): NotePart | null => {
    const match = part.trim().match(/^(.*?\p{L}.*?)\s+(\d[\d\s]*(?:,\d{1,2})?)\s*zł\s*(?:\((.*)\))?$/u);
    const amount = match ? parseAmount(match[2]!) : null;
    return amount === null ? null : { label: match![1]!, amount, detail: match![3] ?? '' };
  });
  return parts.length > 1 && parts.every((part) => part !== null) ? parts : null;
}
