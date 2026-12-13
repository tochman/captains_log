# Feature Specification: Software bill of materials for each Android build

**Feature Branch**: `039-sbom`

**Created**: 2026-12-12

**Status**: Implemented and converged (2026-12-13)

**Input**: User description: "We need to run the story about SBOM" (story US-0606, EPIC-06, not yet in a release plan). Each distributable Android build gets a machine-readable list of what is inside it and which build it is, and the installed app can show the same information.

**Source requirements**: `docs/features/epic-06-application-foundation.md` (US-0606). Builds on spec 001 (Settings screen, the app's build) and spec 007 (the speech engine and the downloadable speech models are components too). Constitution: Principle VII (privacy and security by default; no secrets or journal text anywhere), IX (accessibility), I and II (tests first, coverage).

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Every build comes with a bill of materials I can check (Priority: P1)

The maintainer (who is also the owner) builds the app for the phone and the tablet. Next to each APK there is a bill of materials, a single file, that says exactly which build it describes (version name, version code, the time it was built, the source revision) and lists every component inside the app with its name, version, identifier and licence. The file carries the APK's checksum, so the two can be matched: given an APK and a bill of materials, it can be shown they belong together. Nothing about producing it is done by hand.

**Why this priority**: it is the story's core. Without the file there is nothing to show in the app, to check, or to hand to anyone who asks what is inside it.

**Independent Test**: build the release APK on a clean checkout, find the bill of materials beside it, check that its checksum matches the APK, that it validates against the declared format, and that it names the app's version, the source revision and the components.

**Acceptance Scenarios**:

1. **Given** a clean checkout, **When** the release APK is built, **Then** a bill of materials file is produced beside it without any further step.
2. **Given** an APK and its bill of materials, **When** the APK's SHA-256 is computed, **Then** it equals the checksum recorded in the file, and it differs from the checksum of any other build.
3. **Given** the file, **When** it is read without installing or running anything, **Then** it states the app's version name, version code, build time in UTC and source revision, and lists the components with name, version, package identifier and licence where one is known.
4. **Given** the inventory, **When** it is compared with what the build actually includes, **Then** it covers the Android libraries (with their dependencies), the web libraries bundled into the app, the speech engine (whisper.cpp and ggml, at their pinned versions) and the fonts.

---

### User Story 2 - The installed app tells me which build it is (Priority: P1)

The owner opens Settings and finds a quiet **Software information** section. It shows the version name and code, when it was built, the source revision, and the checksum of the installed app, and below that the list of components with versions and licences. Small, secondary, selectable, so the values can be copied and compared with the file next to the APK. It does not compete with the journal.

**Why this priority**: the owner has two devices and several builds in circulation; knowing which one is installed is the daily use. It is also the only way to check a build without a computer.

**Independent Test**: install a build, open Settings, read the section, and compare the checksum with the one in that build's bill of materials.

**Acceptance Scenarios**:

1. **Given** an installed build, **When** the owner opens Settings and then Software information, **Then** the version name, version code, build time, source revision and the checksum of the installed app are shown.
2. **Given** the same build, **When** the checksum shown in the app is compared with the one in that build's bill of materials, **Then** they are equal.
3. **Given** the component list, **When** it is read, **Then** it is the list of that build's bill of materials, with name, version, identifier and licence for each component that has them, and "unknown" where a licence is not known.
4. **Given** a long list, **When** the owner scrolls it, **Then** it is grouped so it can be scanned, and a value can be selected and copied.
5. **Given** the system text size is enlarged, **When** the section is shown, **Then** the text grows with it, stays legible, and nothing depends on colour alone.

---

### User Story 3 - A bad bill of materials is never published as good (Priority: P2)

If the bill of materials cannot be generated, or does not validate, the build says so loudly and does not hand out an APK that looks complete. A bill of materials that is missing the version, the revision, the checksum or the component list is an error, not a smaller file. Nothing in it can leak a secret: no signing key, password, environment value, account detail or any journal text.

**Why this priority**: an unreliable bill of materials is worse than none, because it is trusted. It comes after the two stories above because it protects them.

**Independent Test**: break each ingredient in turn (no source revision, an invalid file, a missing component list, a secret planted in the environment) and see the build fail or report, and see the planted secret absent from the output.

**Acceptance Scenarios**:

1. **Given** generation fails or the result does not validate, **When** the build runs, **Then** it fails with a message that says which check failed, and no bill of materials is left beside the APK as if it were valid.
2. **Given** the signing keystore, its passwords, the server's secrets and the owner's address in the environment, **When** the file is produced, **Then** none of them appears in it.
3. **Given** the build is not made from a clean source tree, **When** the file is produced, **Then** it says so, so a build with uncommitted changes is not mistaken for the commit it is closest to.

### Edge Cases

- **The package cannot contain its own checksum.** The bill of materials inside the app cannot hold the checksum of the package that contains it. The app therefore works out the checksum of the installed package itself, and the separate file, made after the package is signed, holds the same value. They can be compared; neither is trusted to vouch for the other.
- **No source history** (a build from an unpacked archive): the revision is "unknown" and the file says why; the build does not fail for that alone but it is reported.
- **A component without a licence or version** in its own metadata: listed, with "unknown" for what is missing, never left out.
- **The speech models** are not part of the app and are downloaded later; they are listed separately as downloadable data, with their size and checksum, so the inventory matches what spec 007 says is on the phone.
- **A debug or unsigned build**: still gets a file, and says it is unsigned.
- **A build with no bill of materials** (an older version, or a browser): the Software information section says the information is not available for this build and shows nothing invented.
- **Two builds from the same source revision**: distinguished by build time and checksum.
- **An inventory of several hundred components** on a small screen: stays scrollable and grouped; the section does not push the Settings screen's other content out of reach.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-S01**: Every build of the distributable Android APK MUST produce a bill of materials as a separate file beside the APK, with no manual step.
- **FR-S02**: The bill of materials MUST be in CycloneDX JSON with a declared specification version, and MUST be checked against that format's schema as part of the build.
- **FR-S03**: It MUST identify the application and record the version name, version code, build time in UTC and the source revision (and say when the source tree had uncommitted changes or the revision is unknown).
- **FR-S04**: It MUST list the components included in the built app, with transitive dependencies, and for each the name, version, package identifier and licence where they are known: the Android libraries, the web libraries bundled into the app, the speech engine and its numerical library, and the fonts. Components used only to build or test the app, and not included in it, MUST NOT be listed as included.
- **FR-S05**: The downloadable speech models MUST be listed separately as data that is not installed with the app, with name, source, size, checksum and licence, taken from the same catalogue the app uses to verify downloads, so the two cannot differ.
- **FR-S06**: The file MUST record the SHA-256 checksum of the exact APK it describes, worked out after signing, so the two can be matched. The checksum MUST differ between builds that differ.
- **FR-S07**: If generation or validation fails, or a required item (version, revision, checksum, component list) is missing, the build MUST fail with a message naming the failed check, and MUST NOT leave a bill of materials beside the APK as if it were valid.
- **FR-S08**: The file MUST NOT contain signing keys or passwords, environment values, server addresses beyond what identifies the build, account details, or any journal text. A test MUST plant such values and show they are absent.
- **FR-S09**: The file MUST be readable without installing or running the app, and MUST be among the artefacts that are handed out with the APK (the device guide says where it is and how to match it to an APK).
- **FR-S10**: Settings MUST have a **Software information** section, secondary in weight, that shows the version name, version code, build time, source revision and the SHA-256 of the installed app, using the same build information as the file.
- **FR-S11**: The checksum shown in the app MUST be that of the installed package, worked out on the device, and MUST equal the checksum in that build's bill of materials. If it cannot be worked out, the app says so and shows nothing instead.
- **FR-S12**: The section MUST show the component list of that exact build's bill of materials, grouped, scrollable, with name, version, identifier and licence for each component that has them. What the app shows MUST come from the build's own bill of materials and MUST NOT be typed in separately.
- **FR-S13**: The section MUST be accessible: small but legible text that follows the system text size, sufficient contrast, no information by colour alone, every control named, values selectable or copyable where practical, and no violations reported by the project's accessibility check.
- **FR-S14**: Showing the section MUST NOT send anything off the device and MUST NOT log the inventory or the checksum.
- **FR-S15**: When the build has no bill of materials, the section MUST say so plainly and show no invented values.

### Key Entities

- **Bill of materials**: one file per APK. The application (name, version name, version code, build time, source revision, signed or not, tree clean or not), the APK's checksum, the components, and the downloadable models.
- **Component**: a piece of software included in the app. Name, version, package identifier, licence, and where it came from (Android library, web library, native engine, font).
- **Downloadable model**: a speech model that the app can fetch after installation. Name, source address, size, checksum, licence. Not part of the package.
- **Build information**: the part of the bill of materials the app shows: version name and code, build time, source revision, and the installed package's checksum.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: For every release build, a bill of materials exists beside the APK without any extra step, and it validates against the declared format on every build; a build whose file does not validate never completes as if it had.
- **SC-002**: Given any APK and any bill of materials from this project, the owner can tell in under one minute, with the file and one checksum command, whether they belong together; and from the installed app alone, in under one minute, which build it is.
- **SC-003**: The checksum shown in the installed app equals the one in the build's file in every build checked, on both devices.
- **SC-004**: Every component that the built app includes (checked against the build's own dependency lists, the bundled web libraries, the vendored engine and the fonts) is in the inventory, and none that is only used to build or test is listed as included: zero differences in the check.
- **SC-005**: Zero secrets and zero journal text in the file, shown by a planted-value test.
- **SC-006**: The Software information section raises no accessibility violations, remains legible at the largest system text size, and adding it does not change the time the Settings screen takes to open by more than a barely noticeable amount.

## Assumptions

- The story's format decision stands: CycloneDX JSON. The schema version and the tool that produces it are chosen in the plan.
- "Distributable Android build" means the release APK the owner installs with `adb` or a copied file (the device guide's routes). Debug builds also get a file but are not the target.
- The in-app copy of the bill of materials is the same file minus what cannot be known inside the package (the package's own checksum), and the app computes that checksum itself; this follows from a file not being able to contain a checksum of the package that contains it.
- The component list is read from the build's own records (Android dependency resolution, the web build's bundled modules, the vendored engine's pinned revision), not from a hand-kept list that could drift.
- Licence information is taken from each component's own metadata; where that is missing the entry says "unknown" and the gap is reported, not guessed.
- The story is not yet in a release plan. It goes into v0.0.3 with US-0206, unless the owner says otherwise; US-0606 depends on US-0601 (released) and US-0603 (build and distribute). US-0603 is still open as a story, but the signed release build and the install routes it describes already exist (`deploy/DEVICE-GUIDE.md`), and that is what this builds on.
- Out of scope: signing or attesting the file, publishing it anywhere beyond the APK's folder, vulnerability scanning, and any change to what the app does with the journal.
