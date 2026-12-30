# Specific Rules for Obsidian Projects

Summarizes the rules that are specifically relevant for development of a plugin for the Obsidian note taking app.

## General
1. Never use `process.env`. It won't work on mobile.

## Logging
1. A log is for diagnosis and a `Notice` is for the user. When a failure needs user action, it gets both. A silent transient failure gets a log only.

## Releasing
1. Once the release is published, show the link https://community.obsidian.md/account/plugins/mirror-tasks in the closing message and say that pressing the button to check for new releases there might speed up the release process. Mention it only this once: do not ask whether it was done, do not remind the human again and do not list it as an open item. Not every release needs it.
