# Local Docker workflow

- For interactive local work, reuse the persistent `ma-nc33-preview`, `ma-nc34-preview` and `ma-nc35-preview` Compose projects. Start/update the selected preview with `scripts/ci/start-preview.sh`; preserve its volumes, media, comments and saved app settings.
- Do not create disposable local test stacks unless the user explicitly requests isolated/destructive testing. CI may continue using its isolated stacks.
- Use `npm run test:local` and short, targeted checks. Do not launch the full matrix unless explicitly requested. If a requested reproduction does not reproduce the issue, report it without repeated attempts.
- NC35 is currently a local app-compatibility preview. Preparing it must not silently expand the release compatibility range or CI matrix.
