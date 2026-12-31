import { useCallback, useRef, useState } from 'react';
import { importFinance, type FinanceImport } from '../lib/notion/notionFinance';
import { notionSettings, parseDatabaseId } from '../lib/notion/notionSettings';

const CACHE_KEY = 'nf:finance-cache';

function readCache(): FinanceImport | null {
  try { const raw = localStorage.getItem(CACHE_KEY); return raw ? JSON.parse(raw) as FinanceImport : null; } catch { return null; }
}

function writeCache(data: FinanceImport | null) {
  try { if (data) localStorage.setItem(CACHE_KEY, JSON.stringify(data)); else localStorage.removeItem(CACHE_KEY); } catch { /* storage full or unavailable */ }
}

export interface SavingsController {
  data: FinanceImport | null;
  loading: string | null;
  error: string | null;
  connected: boolean;
  connect: (token: string, databaseInput: string) => Promise<string | null>;
  refresh: () => Promise<void>;
  disconnect: () => void;
}

// The last import is kept in the browser and shown on open; Notion is only queried when connecting or on a manual refresh.
export function useSavings(): SavingsController {
  const [data, setData] = useState<FinanceImport | null>(readCache);
  const [loading, setLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [connected, setConnected] = useState(() => Boolean(notionSettings.token() && parseDatabaseId(notionSettings.databaseInput())));
  const busy = useRef(false);

  const load = useCallback(async (token: string, pageId: string): Promise<string | null> => {
    if (busy.current) return null;
    busy.current = true;
    setError(null);
    try {
      const result = await importFinance(token, pageId, setLoading);
      setData(result);
      writeCache(result);
      return null;
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      setError(message);
      return message;
    } finally {
      busy.current = false;
      setLoading(null);
    }
  }, []);

  const refresh = useCallback(async () => {
    const pageId = parseDatabaseId(notionSettings.databaseInput());
    if (notionSettings.token() && pageId) await load(notionSettings.token(), pageId);
  }, [load]);

  const connect = useCallback(async (token: string, databaseInput: string) => {
    const pageId = parseDatabaseId(databaseInput);
    if (!pageId) return 'Paste the link to the Finanse page.';
    const failure = await load(token, pageId);
    if (!failure) { notionSettings.save(token, databaseInput); setConnected(true); }
    return failure;
  }, [load]);

  const disconnect = useCallback(() => { notionSettings.forgetToken(); writeCache(null); setData(null); setConnected(false); }, []);

  return { data, loading, error, connected, connect, refresh, disconnect };
}
