# Contributing to Knothole

Thanks for your interest. Bug reports, fixes and documentation improvements are all
welcome.

## Before you start

- **Bugs:** open an [issue](https://github.com/Manuel-dev01/knothole/issues/new/choose)
  with the bug template. Logs help: see
  [Logs and debugging](docs/DEVELOPMENT.md#logs-and-debugging).
- **Features:** open an issue first to discuss the idea, so work isn't wasted.
- **Security problems:** don't open an issue; follow [SECURITY.md](SECURITY.md).

## Development

Setup, running several peers, scripts and the engineering rules are in
[docs/DEVELOPMENT.md](docs/DEVELOPMENT.md). The design is explained in
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Pull requests

1. Fork the repository and create a branch from `main`.
2. Keep the change focused; one topic per pull request.
3. Run the checks:

   ```sh
   npm run lint
   npm test
   ```

4. If you changed anything under `workers/`, build and boot the packaged app
   (`npm run package`, then run `out/Knothole-*/Knothole.exe`), and say so in the pull
   request.
5. Update the docs if behaviour changes, and add a line to
   [CHANGELOG.md](CHANGELOG.md) under a new "Unreleased" heading.
6. Describe what you changed, why, and how you tested it.

## Style

- Prettier and lunte formatting (`npm run format`).
- UI: strict TypeScript. Worker: JavaScript with `// @ts-check` and JSDoc types from
  `shared/protocol.ts`.
- Small commits with clear, imperative messages ("Load the whole message history").
- Peer content is always rendered as text.

## License

By contributing you agree that your contributions are licensed under the
[Apache License 2.0](LICENSE).
