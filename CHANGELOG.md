# Changelog

All notable changes to Captain's Log are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project aims to follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- Initial product requirements and MVP scope.
- Open-source contribution and community policy documents.

### Fixed

- Security: a percent-encoded path such as `/%61pi/items` skipped the owner-session guard and answered without a sign-in. The guard now decides on the matched route and denies by default.

### Changed

- Same-day journal entries are now appended to the end of today's date section in the order they were recorded, instead of being inserted above earlier entries.
- README describes the intended product, development status, and contributor entry points.

### Notes

- The project is in the requirements and planning stage. No production release has been published yet.
