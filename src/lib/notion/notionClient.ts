// Notion's API sends no CORS headers, so the browser cannot call api.notion.com directly. Locally the Vite dev/preview server proxies /notion-api (see vite.config.ts); the GitHub Pages build sets VITE_NOTION_API_BASE to the Cloudflare Worker proxy (see .github/workflows/deploy.yml).
const API_BASE: string = import.meta.env.VITE_NOTION_API_BASE ?? '/notion-api';
const NOTION_VERSION = '2025-09-03';
// Notion allows an average of 3 requests per second per integration.
const MIN_INTERVAL_MS = 350;
const MAX_ATTEMPTS = 4;

export class NotionError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export interface NotionRichText {
  plain_text: string;
}

export type NotionPropertyValue = { id: string } & (
  | { type: 'title'; title: NotionRichText[] }
  | { type: 'rich_text'; rich_text: NotionRichText[] }
  | { type: 'number'; number: number | null }
  | { type: 'select'; select: { name: string } | null }
  | { type: 'relation'; relation: { id: string }[] }
  | { type: 'date'; date: { start: string; end?: string | null } | null }
  | { type: string; [key: string]: unknown });

export interface NotionPage {
  object: 'page';
  id: string;
  url: string;
  properties: Record<string, NotionPropertyValue>;
}

export interface NotionPropertySchema {
  id: string;
  name: string;
  type: string;
  select?: { options: { name: string }[] };
  relation?: { data_source_id?: string };
}

interface NotionBlock {
  id: string;
  type: string;
  child_database?: { title: string };
}

interface NotionList<T> {
  results: T[];
  has_more: boolean;
  next_cursor: string | null;
}

interface NotionDatabase {
  id: string;
  data_sources: { id: string; name: string }[];
}

function friendlyMessage(status: number, code: string, message: string): string {
  if (status === 401) return 'Notion rejected the token. Check that it is the secret of an internal integration.';
  if (status === 404 || code === 'object_not_found') return 'Not found. Check the link and that the Finanse 2026 page is shared with your integration (••• → Connections).';
  if (status === 403) return 'The integration has no access. Give it permission to read, update and insert content.';
  if (status === 502 || status === 504) return 'Could not reach Notion through the proxy. Locally, run the app with "npm run dev" or "npm run preview".';
  return message || `The request to Notion failed (${status}).`;
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export class NotionClient {
  private readonly token: string;
  private lastRequest = 0;
  private chain: Promise<unknown> = Promise.resolve();

  constructor(token: string) {
    this.token = token;
  }

  // Requests run one at a time and spaced out, which keeps us under the rate limit.
  request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const run = this.chain.then(() => this.send<T>(method, path, body));
    this.chain = run.catch(() => undefined);
    return run;
  }

  private async send<T>(method: string, path: string, body: unknown, attempt = 1): Promise<T> {
    const elapsed = Date.now() - this.lastRequest;
    if (elapsed < MIN_INTERVAL_MS) await wait(MIN_INTERVAL_MS - elapsed);
    this.lastRequest = Date.now();

    // A create that seems to have failed may still have gone through, and repeating it would add the row twice.
    const repeatable = !(method === 'POST' && path === '/pages');
    let response: Response;
    try {
      response = await fetch(`${API_BASE}${path}`, { method, headers: { Authorization: `Bearer ${this.token}`, 'Notion-Version': NOTION_VERSION, 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    } catch {
      if (repeatable && attempt < MAX_ATTEMPTS) { await wait(1000 * attempt); return this.send(method, path, body, attempt + 1); }
      throw new NotionError(0, 'network', 'Network error while talking to Notion.');
    }

    if ((response.status === 429 || (repeatable && response.status >= 500)) && attempt < MAX_ATTEMPTS) {
      const retryAfter = Number(response.headers.get('Retry-After'));
      await wait(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 1000 * attempt);
      return this.send(method, path, body, attempt + 1);
    }

    const payload = await response.json().catch(() => ({})) as { code?: string; message?: string };
    if (!response.ok) throw new NotionError(response.status, payload.code ?? '', friendlyMessage(response.status, payload.code ?? '', payload.message ?? ''));
    return payload as T;
  }

  async retrieveDataSourceId(databaseId: string): Promise<string> {
    const database = await this.request<NotionDatabase>('GET', `/databases/${databaseId}`);
    const dataSource = database.data_sources[0];
    if (!dataSource) throw new NotionError(400, 'no_data_source', 'This database has no data source.');
    return dataSource.id;
  }

  async retrieveDataSourceSchema(dataSourceId: string): Promise<Record<string, NotionPropertySchema>> {
    const dataSource = await this.request<{ properties: Record<string, NotionPropertySchema> }>('GET', `/data_sources/${dataSourceId}`);
    return dataSource.properties;
  }

  // Empty when the id belongs to a database rather than a page.
  async childDatabases(pageId: string): Promise<{ id: string; title: string }[]> {
    const databases: { id: string; title: string }[] = [];
    let cursor: string | null = null;
    try {
      do {
        const list: NotionList<NotionBlock> = await this.request('GET', `/blocks/${pageId}/children?page_size=100${cursor ? `&start_cursor=${encodeURIComponent(cursor)}` : ''}`);
        databases.push(...list.results.flatMap((block) => block.type === 'child_database' && block.child_database ? [{ id: block.id, title: block.child_database.title }] : []));
        cursor = list.has_more ? list.next_cursor : null;
      } while (cursor);
    } catch (e) {
      if (!(e instanceof NotionError) || (e.status !== 400 && e.status !== 404)) throw e;
    }
    return databases;
  }

  async queryAllPages(dataSourceId: string, onProgress?: (loaded: number) => void): Promise<NotionPage[]> {
    const pages: NotionPage[] = [];
    let cursor: string | null = null;
    do {
      const list: NotionList<NotionPage> = await this.request('POST', `/data_sources/${dataSourceId}/query`, { page_size: 100, result_type: 'page', ...(cursor ? { start_cursor: cursor } : {}) });
      pages.push(...list.results.filter((r) => r.object === 'page'));
      onProgress?.(pages.length);
      cursor = list.has_more ? list.next_cursor : null;
    } while (cursor);
    return pages;
  }

  createPage(dataSourceId: string, properties: Record<string, unknown>): Promise<NotionPage> {
    return this.request('POST', '/pages', { parent: { type: 'data_source_id', data_source_id: dataSourceId }, properties });
  }

  updatePage(pageId: string, body: { properties?: Record<string, unknown>; in_trash?: boolean }): Promise<NotionPage> {
    return this.request('PATCH', `/pages/${pageId}`, body);
  }
}
