# NotionFinance

Monthly gain, income, expenses and savings from the Notion page **Finanse / Finanse 2026**, read live from the Notion API in the browser. Same setup as NotionActivity and NotionFamilyTree: Vite + React + TypeScript + Tailwind, the token and page link are entered on the start screen and kept only in the browser's localStorage, and the last import is cached there. Notion is queried only when connecting and when you press the refresh button; opening the page shows the cached data. Changes are written to Notion only when you press **Save to Notion** or delete a month.

## Running

```
npm install
npm run dev
```

Notion's API sends no CORS headers, so locally the Vite dev/preview server proxies `/notion-api` to `api.notion.com`. The GitHub Pages build (`.github/workflows/deploy.yml`) points `VITE_NOTION_API_BASE` at the Cloudflare Worker proxy instead.

## Connecting

1. Create an internal integration at https://www.notion.so/profile/integrations (it needs to read, update and insert content) and copy its secret.
2. In Notion, open the **Finanse 2026** page → `•••` → **Connections** and add the integration. The four databases on the page are included.
3. Paste the secret and the page link on the start screen.

## Editing

- **New month** offers the month after the newest one, or one that exists in Notion but is still empty, with the accounts of the last filled month and blank amounts. Accounts left blank are not saved.
- **Edit** next to a month's name edits its balances, income and expenses.
- The editor compares income minus expenses with the change in balances, which must agree to the grosz.
- Banks and categories come from the options in Notion; add new ones there.
- Only changed rows are written. Removed rows and deleted months go to Notion's trash. If a save fails halfway, saving again continues where it stopped.

## How the data is read

- **Snapshoty** has one row per month (`Nazwa`, `Data`). Rows in **Oszczędności**, **Przychody** and **Wydatki** belong to the month their `Snapshot` relation points to. The databases are found through the relations of Snapshoty, so only its name matters.
- The sums and `Zmiana` columns in Notion are not used; the app adds up the rows itself.
- The gain of a month is the change in balances since the month before. When that month has no balances, it is income minus expenses. When both are known and differ, the dashboard says so.
- Categories are compared with the previous month or with the monthly average of the selected period; the switch is next to the month's name.
- Averages cover the period selected at the top; **Custom** lets you pick the first and last month. The trend chart starts where that period ends, covers the next 1 to 5 years and adds the period's average gain every month. For a period in the past it also shows how the savings really went on.
