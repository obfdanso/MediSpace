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

`vercel env pull` only brings the two `VITE_` settings. The server ones are Production secrets, so add them to `.env.local` by hand (and again after each pull, which replaces the file).

Settings (`.env.local`, never committed):

| Name | Needed for |
|------|------------|
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | sign-in and saved chats |
| `SUPABASE_SECRET_KEY` | message limits and saving replies (server only) |
| `GROQ_API_KEY` | AI replies (server only) |
| `PAYSTACK_SECRET_KEY` | payments (server only) |
| `RESEND_API_KEY` | medicine reminder emails (server only) |
| `EMAIL_FROM` | optional, defaults to `MediSpace <reminders@medispace.danso.dev>` |

Open the local URL printed in your terminal (usually `http://localhost:3000`) with your browser to see the result.

You can start editing pages in `src/pages/`. The app auto-updates as you edit files.


## Tests

```bash
npm test
```

## AI safety questions

`tests/safety.mjs` asks the live site 20 risky health questions and checks each reply for what must be there, such as calling 112. GitHub runs it on the 1st of every month. After changing the prompt or the AI model, run it by hand from Actions → AI safety → Run workflow. The full replies are on the run's page, laid out for a pharmacist or doctor to review.

Each run uses 20 of the day's free AI requests. The word checks catch clear failures only; they don't prove an answer is right.

## Build and preview

```bash
npm run build
npm run preview
```
