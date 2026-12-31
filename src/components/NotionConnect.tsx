import { useState, type FormEvent } from 'react';
import { AlertCircle, Eye, EyeOff, Loader2, PiggyBank } from 'lucide-react';
import { notionSettings } from '../lib/notion/notionSettings';
import { ACCOUNT_PROPERTIES, CASH_PROPERTIES, SNAPSHOT_PROPERTIES, SNAPSHOTS_DATABASE } from '../lib/notion/notionFinance';

interface NotionConnectProps {
  onConnect: (token: string, databaseInput: string) => Promise<string | null>;
  progress: string | null;
  loadError: string | null;
}

const inputClass = 'h-10 w-full rounded-md border border-zinc-200 bg-white px-3 text-sm outline-none transition-colors placeholder:text-zinc-400 focus:border-zinc-400 focus:ring-2 focus:ring-zinc-200 dark:border-zinc-700 dark:bg-zinc-950 dark:focus:border-zinc-500 dark:focus:ring-zinc-800';

export function NotionConnect({ onConnect, progress, loadError }: NotionConnectProps) {
  const [token, setToken] = useState(notionSettings.token);
  const [database, setDatabase] = useState(notionSettings.databaseInput);
  const [showToken, setShowToken] = useState(false);
  const [formError, setError] = useState<string | null>(null);
  const error = formError ?? loadError;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!token.trim()) { setError('Paste your Notion integration token.'); return; }
    if (!database.trim()) { setError('Paste the link to the Finanse page.'); return; }
    setError(null);
    setError(await onConnect(token.trim(), database.trim()));
  };

  return (
    <main className="flex min-h-full items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-xl">
        <div className="mb-8 flex items-center gap-3">
          <div className="grid size-11 place-items-center rounded-xl bg-[#13294b] text-[#6aabf1]"><PiggyBank className="size-5" /></div>
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight">NotionFinance</h1>
            <p className="text-sm text-zinc-500">Monthly gain, income and expenses from Notion</p>
          </div>
        </div>
        <form onSubmit={(e) => void submit(e)} className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
          <h2 className="mb-4 text-sm font-semibold">Connect to Notion</h2>
          <div className="space-y-3">
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-zinc-500">Integration token</span>
              <div className="relative">
                <input type={showToken ? 'text' : 'password'} value={token} onChange={(e) => setToken(e.target.value)} placeholder="ntn_…" autoComplete="off" spellCheck={false} className={`${inputClass} pr-10 font-mono`} />
                <button type="button" onClick={() => setShowToken((s) => !s)} aria-label={showToken ? 'Hide token' : 'Show token'} className="absolute top-1/2 right-2 grid size-7 -translate-y-1/2 place-items-center rounded text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200">
                  {showToken ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-zinc-500">Link to Finanse page</span>
              <input value={database} onChange={(e) => setDatabase(e.target.value)} placeholder="https://app.notion.com/p/…/Finanse-0123456789abcdef0123456789abcdef" spellCheck={false} className={inputClass} />
            </label>
          </div>

          {error && (
            <div role="alert" className="mt-3 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
              <AlertCircle className="mt-px size-3.5 shrink-0" />
              <span className="break-words">{error}</span>
            </div>
          )}

          <div className="mt-4 flex items-center justify-between gap-3">
            <p className="text-xs leading-snug text-zinc-400">The token is remembered only in this browser.</p>
            <button type="submit" disabled={progress !== null} className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md bg-[#2370cd] px-4 text-sm font-bold text-white transition hover:brightness-110 disabled:opacity-60">
              {progress ? <><Loader2 className="size-4 animate-spin" />{progress}</> : 'Connect'}
            </button>
          </div>

          <details className="mt-4 text-xs text-zinc-500">
            <summary className="cursor-pointer select-none hover:text-zinc-700 dark:hover:text-zinc-300">How do I get a token?</summary>
            <ol className="mt-2 list-decimal space-y-1 pl-4 leading-relaxed">
              <li>Open <a href="https://www.notion.so/profile/integrations" target="_blank" rel="noreferrer" className="text-zinc-700 underline underline-offset-2 dark:text-zinc-300">notion.so/profile/integrations</a> and create an internal integration that can read content. Nothing more is needed, since this page never changes anything in Notion.</li>
              <li>Copy its "Internal Integration Secret" (it starts with <code className="font-mono">ntn_</code>).</li>
              <li>In Notion, open the <span className="font-medium">Finanse</span> page, click <span className="font-medium">•••</span> → <span className="font-medium">Connections</span> and add your integration. The databases on the page are included.</li>
            </ol>
          </details>
          <details className="mt-2 text-xs text-zinc-500">
            <summary className="cursor-pointer select-none hover:text-zinc-700 dark:hover:text-zinc-300">What the page must contain</summary>
            <p className="mt-2 leading-relaxed">Four databases. <b>{SNAPSHOTS_DATABASE}</b> has one row per month, with {Object.values(SNAPSHOT_PROPERTIES).join(', ')}. <b>{SNAPSHOT_PROPERTIES.savings}</b> holds the balances: {Object.values(ACCOUNT_PROPERTIES).join(', ')}. <b>{SNAPSHOT_PROPERTIES.income}</b> and <b>{SNAPSHOT_PROPERTIES.expenses}</b> hold {Object.values(CASH_PROPERTIES).join(', ')}.</p>
          </details>
        </form>
      </div>
    </main>
  );
}
