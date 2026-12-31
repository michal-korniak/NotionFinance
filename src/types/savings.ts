export interface Account {
  id: string;
  bank: string;
  name: string;
  amount: number | null;
  url: string;
}

export interface CashItem {
  id: string;
  name: string;
  category: string;
  amount: number | null;
  note: string;
  url: string;
}

// One month: the balances on its last day and everything that came in and went out during it.
export interface Snapshot {
  id: string;
  date: string;
  accounts: Account[];
  income: CashItem[];
  expenses: CashItem[];
  url: string;
}
