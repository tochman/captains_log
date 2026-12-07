# Contributing to Captain's Log

Thank you for your interest in contributing. Captain's Log is an open-source project, and thoughtful feedback, documentation improvements, bug reports and code contributions are welcome.

## Before you start

- Read the [README](README.md) to understand the product goals and current development status.
- Review [docs/FEATURES.md](docs/FEATURES.md) and the relevant epic before proposing or implementing a feature.
- For substantial changes, open an issue first so the scope and approach can be discussed.
- Keep contributions focused. Prefer a small, reviewable change over a broad rewrite.
- Do not include real journal entries, recordings, transcripts, personal information, credentials or access tokens in issues, tests, screenshots or pull requests.

## Issues

When reporting a bug, include the steps to reproduce it, expected behaviour, actual behaviour and relevant environment details. Remove personal or sensitive data from logs and examples.

For feature proposals, explain the user problem, the intended outcome and any important alternatives or trade-offs. Check existing issues and feature stories to avoid duplicates.

## Pull requests

1. Discuss significant changes in an issue before starting implementation.
2. Create a focused branch from the current default branch.
3. Make the smallest coherent change that addresses the issue.
4. Add or update tests and documentation where appropriate.
5. Run relevant tests, formatting and static checks; report what you ran and any checks you could not run.
6. Keep secrets, personal data and generated journal content out of the change.
7. Submit a pull request with a clear summary, motivation, testing notes and links to related issues.

A maintainer may ask for changes, clarification or additional tests before merging. All contributions are subject to review and must follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Design and product decisions

The project prioritises preserving the user's meaning and personal voice, user control over journal changes, privacy, data integrity and recoverability. Changes that affect journal storage, AI-provider data handling, authentication or destructive voice commands should explain their impact on these principles.

## License

By submitting a contribution, you agree that it may be distributed under the repository's [MIT License](LICENSE). You retain copyright in your contribution.
