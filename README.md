This is a React + Vite web app.

## Getting Started

First, run the development server:

```bash
npm install
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

That runs the pages only. Chat, message limits and payments live in `api/`, which needs the Vercel CLI:

```bash
vercel link
vercel env pull .env.local
vercel dev
```

Settings (`.env.local`, never committed):

| Name | Needed for |
|------|------------|
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | sign-in and saved chats |
| `SUPABASE_SECRET_KEY` | message limits and saving replies (server only) |
| `GROQ_API_KEY` | AI replies (server only) |
| `PAYSTACK_SECRET_KEY` | payments (server only) |

Open the local URL printed in your terminal (usually `http://localhost:3000`) with your browser to see the result.

You can start editing pages in `src/pages/`. The app auto-updates as you edit files.

Fonts are loaded via `@fontsource/*` in `app/globals.css`.

## Build and preview

```bash
npm run build
npm run preview
```
