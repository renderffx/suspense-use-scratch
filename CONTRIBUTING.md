# Contributing

## Workflow

1. Fork and clone
2. `pnpm install`
3. `pnpm demo` to start the dev server
4. `pnpm test` during development
5. Push and open a PR

## Requirements

- `pnpm -r exec tsc --noEmit` must pass
- `pnpm -r exec vitest run` must pass
- `pnpm -r build` must pass
- Code must be formatted with Prettier (format-on-save via `.vscode/settings.json`)
- No new dependencies without discussion
- No comments in code — architecture rationale lives in `ARCH.md`

## Structure

- `src/lib/` — core library (zero runtime dependencies beyond React)
- `src/components/` — demo components
- `src/examples/` — example pages
- `tests/` — vitest suite
- `packages/` — standalone distributable packages

## License

By contributing you agree that your changes will be licensed under the MIT license in this repository.
