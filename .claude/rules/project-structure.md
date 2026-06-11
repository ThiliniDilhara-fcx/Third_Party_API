# project-structure — Standard Structure

## Universal Layout
```
/
├── src/                  Application source code
├── tests/                Test files (mirror src/ structure)
├── docs/                 Project documentation
│   ├── api.md            API reference (required before QA phase)
│   ├── SRS.md            Software Requirements Specification
│   └── RTM.md            Requirements Traceability Matrix
├── scripts/              Build, migration, utility scripts
├── .claude/              AI agent configuration (this folder)
├── .env.example          Environment variable template (no secrets)
├── SPEC.md               Product specification
├── STATUS.md             Current phase, tasks, blockers
├── AGENTS.md             Agent configuration
├── CLAUDE.md             AI session rules
└── README.md             Project overview and setup
```

## File Naming
- Source files: `camelCase.ts` or `kebab-case.ts` (pick one, stay consistent)
- Test files: `*.test.ts` or `*.spec.ts` (co-located or in `tests/`)
- Migration files: `YYYYMMDDHHMMSS_description.sql`
- Config files: `kebab-case.json` / `kebab-case.yaml`

## Module Boundaries
- Each module owns its own types, services, and tests
- Cross-module imports go through the module's public index file
- No circular imports — enforce with ESLint or similar

## What Claude Must Not Create Without Asking
- New top-level directories
- New configuration files (tsconfig, eslint, etc.)
- Database migration files
- Files in `src/` outside the planned module scope
