# DrillMap

DrillMap is a self-serve LSAT study-planning app. It turns a student's approved 7Sage analytics into one fixed
Monday–Sunday weekly schedule. Deterministic rules build the schedule. Claude only reads the student's screenshots.

- [GLOSSARY.md](GLOSSARY.md): the words the app and its code use
- [Schedule specification](docs/specs/adaptive-weekly-schedules.md): who decided the scheduling rules, and what is out of scope
- [PRODUCT.md](PRODUCT.md) and [DESIGN.md](DESIGN.md): audience and design judgment
- [Decisions](docs/adr): why the app works this way
- Background: [The LSAT Rulebook](https://claude.ai/code/artifact/fb4b1da9-115a-43bc-90e4-3fef792cef03) and
  [The Engine Blueprint](https://claude.ai/code/artifact/2bb4992b-32cb-4d81-b08b-676e57350096)

## Local setup

Use test data only. Never keep real-site credentials or real students' records on your computer.

1. Run `npm install`.
2. Start Postgres 17 with `docker compose up -d --wait postgres`, or use
   [Homebrew](docs/postgres-foundation.md#homebrew-on-macos).
3. Copy `.env.example` to `.env.local` and fill in the values its comments describe. Leave the others empty: the app
   then writes emails to the terminal log and sends nothing.
4. Run `npm run dev:local`. It applies the migrations and starts the app at `http://localhost:3000`. Google sign-in does
   not work at `127.0.0.1`.
5. Sign up with Google. To make that Account an Admin, run
   `DATABASE_URL=<local value> npm run make-admin -- <email>`, then sign out and back in.

`npm run reset:dev-data -- --yes` deletes every local student.

## Real scans

Leave `ANTHROPIC_API_KEY` unset, in your terminal too, so local scans stay free. For a real scan, use the
`drillmap-testing` key, which has a $5 monthly limit. Keep it in `.env.local` as `ANTHROPIC_TEST_API_KEY`, a name the app
never reads, and pass it to one scan on purpose. The owner shares it through a password manager. Never set
`SCREENSHOT_EXTRACTOR` on the real site.
