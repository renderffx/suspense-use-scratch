# Contributing

## Workflow

1. Fork and clone
2. `npm install`
3. `npm run dev` to start the dev server
4. `npm test` during development
5. Push and open a PR

## Requirements

- `npx tsc --noEmit --strict` must pass
- `npx vitest run` must pass
- No new dependencies without discussion
- No comments in code — architecture rationale lives in `ARCH.md`

## Structure

- `src/lib/` — core library (zero runtime dependencies beyond React)
- `src/components/` — demo components
- `src/examples/` — example pages
- `tests/` — vitest suite

## License

By contributing you agree that your changes will be licensed under the MIT license in this repository.
