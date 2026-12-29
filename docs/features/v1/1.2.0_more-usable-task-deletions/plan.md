# Implementation Plan: 1.2.0, Remaining Changes

Temporary file, deleted once the feature is finished. Work happens directly on `main`, without a branch.

The deletion command, the deletion tag, the security updates and the new release actions are already done and on GitHub (up to commit `0d31f01`). This plan covers what is left: the full list in the dialog, the refactoring, the manual test and the release.

## Order

1. Implementation: slices 1 to 8. Everything is committed locally, nothing is pushed.
2. Manual test: slice 9.
3. Version bump, push and tag: slice 10. Only after the manual test has passed.
4. Check of the pipeline, including the Node.js 20 warning: slice 11.

## Decisions

1. The dialog lists every task it can delete. Each group shows its count, both groups share one scrollable list, and the buttons stay below it. This is the only change in this plan that a user can see.
2. Everything else keeps behavior and wording exactly as they are. Existing tests may be moved and may get a different setup, but what they expect stays the same. The only exception is the dialog test that expects ten titles and "and 3 more".
3. Three messages about the API token move into the Todoist module word for word. The general code keeps a neutral text for each of them, for a provider that brings none of its own.
4. The old setting names from before the rename are still read. The Todoist module translates them right after loading, before the general code sees them.
5. The manual test covers the features of 1.2.0. The version is bumped only afterwards.
6. The manual test plan is not changed by this plan. It, `general-rules.md`, the manual test report of 1.1.0 and this plan are not committed.
7. The build gets no complexity limit.

## Slices

### Slice 1: List every task in the dialog
- `src/views/cleanup-modal.ts`: remove the limit of 10 and the "and N more" line. Put both groups into one container with its own CSS class.
- `styles.css`: limit the height of that container relative to the window and let it scroll, so the buttons stay reachable on a phone too.
- Tests: all 30 titles of a group are listed, no "more" line, and the buttons are outside the scrolling container.
- Commit, together with the changed `spec.md`: `feat: list every task the cleanup command can delete`

### Slice 2: Small simplifications (spec, refactoring 5 and 8)
- The id of the Tasks plugin is defined once in `src/services/tasks-plugin/` and used by `task-line-completer.ts` and `tasks-plugin-reader.ts`.
- `src/views/rendered-anchor.ts` builds its pattern from `BLOCK_ID_PREFIX` in `block-id.ts` instead of repeating `mt-`.
- `task-links.ts`: `isTaskLink()` goes through a table with one check per optional field. The table is typed so that the build fails if a new field is forgotten.
- Tests, written before the change: each optional field once missing, once valid and once invalid.
- Commit: `refactor: define shared ids once and simplify the check of stored links`

### Slice 3: Take Todoist's name from the provider (spec, refactoring 6, first part)
- The log messages in `task-sync.ts`, `line-linker.ts`, `next-occurrence.ts` and `remote-child-sync.ts` use `provider.description.displayName`.
- The sentence about an unreadable recurrence in `task-description.ts` gets the name the same way, through the sync pass. Sentences already in notes are still recognized, because only their beginning is compared.
- Tests: the existing ones, plus one with a provider of another name.
- Commit: `refactor: take the provider's name from the provider`

### Slice 4: Move token messages and old setting names into the Todoist module (spec, refactoring 6, second part)
- `task-provider-error.ts`: neutral texts instead of the ones about a token. A provider can hand its own message to `TaskProviderError`.
- `src/services/todoist/`: a new file with the three token messages, used by `todoist-credentials.ts` and by the reading of Todoist's answers in `todoist-payloads.ts`.
- `ProviderDescription` gets the hint shown while nothing is configured, and `connection-status-text.ts` uses it.
- `src/services/todoist/`: a new file that translates `todoistProjectId`, `todoistProjectName` and `todoistApiTokenSecretName` into today's names. `main.ts` calls it after loading, and `stored-data.ts` no longer knows them.
- Tests: each message word for word, old names alone, old and new names together (the new ones win), unreadable settings.
- Architecture rule 2 gets an addition: no text outside the module names Todoist or assumes its kind of login.
- Commits: `refactor: keep the messages about the API token in the Todoist module`, `refactor: read the old setting names in the Todoist module`

### Slice 5: Make every helper of the sync required (spec, refactoring 7)
- `TaskSyncDependencies`: no optional entries and no defaults in the constructor any more. `main.ts` already passes all of them.
- `src/__tests__/support/`: one set of test defaults, used by `sync-harness.ts` and `fake-todoist.ts`.
- Why it matters: if `existsOutsideIgnoredFiles` were forgotten today, the build would pass, and tasks whose line was only moved would be deleted.
- Commit: `refactor: require every dependency of the sync`

### Slice 6: Split `task-sync.ts` (spec, refactoring 1)
- `task-sync.ts` keeps the whole run: project, scope, order of the steps, saving.
- `note-sync.ts` (new) syncs one note: read it, go through its lines, write its edits, report its failure.
- `task-line-sync.ts` (new) decides about one task line: skip, create, re-link, sync, recreate or remove.
- The waiting time for new lines, the duplicate check and the housekeeping are created once in `task-sync.ts` and passed on. A second copy of any of them would lose what it remembers between runs.
- The order of the steps, and what is saved when a step fails, stay as they are.
- Commits: `refactor: move the decisions about one task line into a file of their own`, `refactor: move the sync of one note into a file of its own`

### Slice 7: Split the two next larger files and the large test (spec, refactoring 2, 3 and 4)
- `completion-sync.ts` (new) takes the syncing of the completion out of `linked-line-sync.ts`, including the next occurrence. It still runs after all other values of the line and before the parent.
- `pass-edits.ts` (new) takes the collecting of note changes out of `sync-pass.ts`.
- `todoist-provider-nesting.test.ts` (new) takes the two groups of tests about completed parents out of `todoist-provider.test.ts`.
- Commits: `refactor: move the sync of the completion into a file of its own`, `refactor: move the collecting of note changes into a file of its own`, `test: move the tests about nested tasks into a file of their own`

### Slice 8: Finish the implementation
- Run `npm run lint`, `npm run build` and `npm run test:all`. The Todoist token is available in this shell, so the tests against the real Todoist run too.
- Check that the split files have at most about 250 lines, that `isTaskLink()` has a complexity of at most 10, and that no expectation was changed besides decision 2.
- Update `claude.md` and `gemini.md` alike: new file names, full list in the dialog. Update `README.md` and `DEVELOPMENT.md` where they describe any of this.
- Copy the build into the test vault.
- Commit: `docs: describe the refactored sync and the full list in the dialog`

### Slice 9: Manual test
- Run `manual-test-plan.md`. Tasks have to be prepared at least 65 minutes before the main part, because a task is only marked after one hour.
- You test what Claude cannot: the dialog and the setting on a phone, two devices at once, and running the command without a network.
- Fix every failed test of priority 1, repeat it and the tests it could affect. You decide about failed tests of priority 2 and 3.
- **Stop here until you say the test has passed.**
- Commits: one `fix:` per problem

### Slice 10: Version bump and release
- Repeat `npm run lint`, `npm run build` and `npm run test:all` if the manual test led to fixes.
- Bump the version to 1.2.0 in `package.json`, `package-lock.json`, `manifest.json` and `versions.json`.
- Delete this plan.
- Commit: `chore: bump the version to 1.2.0`
- Ask you before pushing `main` and the tag `1.2.0`. The tag starts the release.

### Slice 11: Check the pipeline
- The release workflow of 1.2.0 ran through, and the release contains `main.js`, `manifest.json` and `styles.css`.
- **Its page shows no Node.js 20 warning.** The run of 1.1.0 still had one, for `checkout@v4`, `setup-node@v4` and `action-gh-release@v2`. All three were updated since, and on 28 December 2026 all four actions in the workflow were confirmed to use Node.js 24. Only a real run can prove that the warning is gone.
- If a warning is left, update the action it names. That needs no new version, but shows only with the next release.
- No Dependabot alert is open. On 28 December 2026 there was none.
