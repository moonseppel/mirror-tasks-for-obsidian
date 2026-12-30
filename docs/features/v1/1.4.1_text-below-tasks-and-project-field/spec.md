# Text Below Tasks and Project Field

Two fixes found while testing 1.4.0 by hand: the Tasks plugin makes text below a task disappear in reading view, and an emptied "Project" field shows a project that is not in use.

## Scenarios

### Scenario: Text below a task
- **GIVEN** the Tasks plugin is enabled
- **AND** a task has plain text, paragraphs, a code block, a quote or a callout indented below it
- **WHEN** the note is opened in reading view
- **THEN** all of it is displayed below the task, in the order of the note
- **AND** it looks closely similar to how it looks without the Tasks plugin

### Scenario: Leaving the project field without picking a project
- **GIVEN** a project is selected
- **WHEN** the user empties the "Project" field or types into it, and leaves it without picking a suggestion
- **THEN** the field shows the name of the selected project again
- **AND** the selected project is unchanged

## Requirements
1. Text below a task is displayed for every task in reading view, whether Mirror Tasks syncs it or not, also below nested tasks and with "Strict line breaks" on and off.
2. Lists and nested tasks below a task are displayed as before.
3. Without the Tasks plugin, reading view is left as it is.
4. Only the display changes, never the note or the task in Todoist.

## Non-Features
1. The Tasks plugin does not use the text any further: it does not appear in query results, filters or the edit window.
2. The look does not have to match exactly, and only Obsidian's default theme is checked.
3. Emptying the "Project" field does not select the Inbox.
