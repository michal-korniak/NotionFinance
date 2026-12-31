# NotionFinance

Monthly gain, income, expenses and savings from the Notion page **Finanse**, read live from the Notion API in the browser. Same setup as NotionActivity and NotionFamilyTree: Vite + React + TypeScript + Tailwind, the token and page link are entered on the start screen and kept only in the browser's localStorage, and the last import is cached there. Notion is queried only when connecting and when you press the refresh button; opening the page shows the cached data. The app is read-only: edit the data in Notion, then press refresh.

## Running

```
npm install
npm run dev
```

Notion's API sends no CORS headers, so locally the Vite dev/preview server proxies `/notion-api` to `api.notion.com`. The GitHub Pages build (`.github/workflows/deploy.yml`) points `VITE_NOTION_API_BASE` at the Cloudflare Worker proxy instead.

## Connecting

1. Create an internal integration at https://www.notion.so/profile/integrations (it only needs to read content) and copy its secret.
2. In Notion, open the **Finanse** page → `•••` → **Connections** and add the integration. The four databases on the page are included.
3. Paste the secret and the page link on the start screen.

## How the data is read

- **Snapshoty** has one row per month (`Nazwa`, `Data`). Rows in **Oszczędności**, **Przychody** and **Wydatki** belong to the month their `Snapshot` relation points to. The databases are found through the relations of Snapshoty, so only its name matters.
- The sums and `Zmiana` columns in Notion are not used; the app adds up the rows itself.
- The gain of a month is the change in balances since the month before. When that month has no balances, it is income minus expenses. When both are known and differ, the dashboard says so.
- Categories are compared with the previous month or with the monthly average of the selected period; the switch is next to the month's name.
- Averages cover the period selected at the top; **Custom** lets you pick the first and last month. The trend chart starts where that period ends, runs until the month you choose and adds the period's average gain every month. For a period in the past it also shows how the savings really went on.
