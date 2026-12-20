# Story database migrations

`001_book_schema.sql` defines the book domain used as the source layer for
script and short-drama production.

The migration targets PostgreSQL 15 or newer and expects application code to
generate UUID/ULID string IDs. It deliberately does not create screenplay,
storyboard, media, generation-job, timeline, or billing tables. Those domains
should reference `books.id` and be added in later migrations.

The book tables retain source text, revisions, AI analysis evidence, and
confirmed entities separately. AI output should be stored as a draft or report
until a user accepts it. The application enforces permissions, approval, and
version selection; the schema does not install row-level access policies.

Run `npm run migrate -w @agentic-box/theater` after compiling the app. The
runner applies migrations transactionally and verifies recorded checksums.
Development uses the local PGlite directory unless `DATABASE_URL` is set.

For an existing database manually initialized with exactly `001_book_schema.sql`,
back it up and run `npm run migrate -w @agentic-box/theater -- --baseline-book`.
`002_workspace_projects.sql` renames the legacy adaptation table, preserving
its identifiers and related data. To claim a legacy workspace, append its ID
to the account command. The provision command rejects missing or claimed IDs.
Composite foreign keys prevent cross-book and cross-workspace links. Use the
book's soft-delete fields for normal removal.
