# Public Release

## Requirements
1. The `description` in `manifest.json` starts with an action statement, has at most 250 characters, ends with a period, contains no emoji or special characters, and does not start with "This plugin".
2. The official Obsidian ESLint plugin (`eslint-plugin-obsidianmd`) is part of the lint configuration with its recommended rules, and `npm run lint` reports no errors and no warnings.
3. The integration tests move from `src/__integration__/` to `src/__tests__/integration/`, a folder the Community directory's scanner skips.
4. `npm test` still runs only the offline suite, `npm run test:integration` only the live suite, and `npm run test:all` both in one run.
5. The README no longer calls the plugin a public beta and describes installing it from the Community directory first, with BRAT and manual installation kept as alternatives.
6. The README has a disclosures section stating that a Todoist account is required, that the plugin connects only to the Todoist API, to read and write tasks, that it collects no telemetry, and that it writes block ids into the notes it syncs.
7. The README states what 1.0.0 promises: the stored data and the format written into notes and Todoist stay compatible, and an incompatible change comes with a migration or a new major version.
8. The README has no spelling mistakes, and every link in it works on the Community directory's listing page.
9. The release workflow refuses a tag that does not equal the version in `manifest.json` character for character, a leading `v` included.
10. The migration from TaskBridge (spec 0.12.0) is removed, together with everything that recognizes TaskBridge's `data.json`, device tag key, `tb-` block ids, footer and notices, and everything 0.12.0 added for the migration: the confirmation modal, the confirmation section in the settings tab, the migration's entries in `data.json`, disabling TaskBridge and its notice, and hiding `tb-` and `ots-` block ids in reading view.
11. The version is 1.0.0 in `manifest.json`, `package.json` and `versions.json`.
12. `npm run build` and `npm run test:all` pass.

## Non-Features
1. Renaming the plugin, and migrating everything that carries its current name, is a separate v0 feature released before this one.
2. Submitting the plugin to the Community directory and filling in its listing (icon, descriptions, categories, payment type Free, screenshots) happen by hand in the browser and change nothing in the repository.
