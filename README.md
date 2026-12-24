# Venn Connections

**Live site:** https://manyajainrkm-venn-connections.manyajainrkm.workers.dev/

What Venn is. Most apps match people by category: your major, your job title, your hometown. Venn matches on how you like to spend your time. You move a few sliders, pick up to five interests and, if you like, add one short line. It takes about a minute. The result is one list of people, and one slider that decides what kind of connection you're looking for. Slide it left and you get people to study or build with. Slide it right and you get people who share your sense of humor. The list re-sorts live as you drag. It's for students whose schedules don't leave room for meeting people by chance.

## How this was built

Venn is my own idea. The concept — matching people on how they write about themselves rather than on categories, with a single Work/Personal slider that re-ranks the list live — is original, and the layout is mine, shaped with references from the sources below.

It was built with a mix of AI tools and references rather than a single platform:

- **[Fetch.ai](https://fetch.ai)** — agent and matching ideas.
- **[Devin](https://devin.ai)** — autonomous coding assistance.
- **[Claude Code](https://claude.com/claude-code)** — pair-programming and implementation.
- **[GitHub](https://github.com)** — open-source code references.
- **[Google Summer of Code](https://summerofcode.withgoogle.com)** — project and documentation references.

The code is mine to own: push to `main` on GitHub to keep it in sync.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run db:setup   # creates the local SQLite DB and seeds the people
npm run dev
```

## Backend

Venn is a **TanStack Start** app, so the backend lives in this same project — no
separate server. Data is persisted in SQLite via **Drizzle ORM** and the
**libSQL** driver.

- **Schema** — `src/db/schema.ts` (`people`, `person_answers`, `submissions`,
  `submission_answers`, `connection_requests`).
- **Server functions** — `src/api/venn.ts`:
  - `getPeople` — reads every person + their answers (called by the route loader).
  - `submitOnboarding` — saves a visitor's vibes, interests, optional line, blend, and activity picks.
  - `setConnection` — records/toggles a "Connect" request.
- **Email verification** — `src/api/auth.ts` and `src/auth/`. Codes last 10 minutes, work
  once and lock after five wrong tries. Codes and session tokens are stored only as hashes.
  It is off until the secrets in [DEPLOY.md](DEPLOY.md) Part 3 are set; `npm run dev`
  prints codes in the terminal instead of emailing them.
- **Seed data** — `src/db/seed.ts` loads the eight starter people.

Useful scripts:

```sh
npm run db:push    # apply the schema to the database
npm run db:seed    # insert the starter people (idempotent)
npm run db:setup   # push + seed in one step
```

**Local vs. production.** Local dev writes to `./.data/venn.db` (gitignored).
For a deployed build (the Cloudflare Workers target), point it at a hosted
libSQL database such as [Turso](https://turso.tech) by setting:

```sh
TURSO_DATABASE_URL=libsql://your-db.turso.io
TURSO_AUTH_TOKEN=your-token
```

No application code changes between the two — same Drizzle schema and queries.
