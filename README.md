# Market Watch

**Live demo:** [market-watch-badalsharma138.onrender.com](https://market-watch-badalsharma138.onrender.com)

A responsive stock market dashboard that streams simulated prices in real time. The displayed prices are for demonstration only and are not live financial data.

![Market Watch desktop view](docs/screenshots/desktop.png)

## Features

- Live price updates over WebSockets
- Searchable stock selector with remembered selections
- Sortable market table with pinned columns and horizontal scrolling
- Responsive layout for desktop and mobile

## Tech stack

- **Frontend:** React, TypeScript, Vite
- **Backend:** NestJS, TypeScript, WebSockets

## Run locally

Requires Node.js 22.12 or newer.

```bash
npm run setup
npm run dev
```

Open [http://localhost:5173](http://localhost:5173).

## Tests and build

```bash
npm test
npm run build
```
