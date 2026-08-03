# poi-plugin-drop-counter

English | [日本語](https://github.com/KOU050223/poi-plugin-drop-counter/blob/main/README.ja.md)

Automatically tracks ship-farming runs in [poi](https://poi.moe/), a browser tool for Kantai Collection.

## Screenshot

![Drop Counter plugin panel in poi](https://raw.githubusercontent.com/KOU050223/poi-plugin-drop-counter/main/docs/images/ui.png)

## Features

- Create and switch between farming sessions, each with a map, target node, and target ships
- Automatically track sortie count, target-node arrivals, and reach rate
- Summarize results by victory rank, retreat node, and ships dropped at the target node
- Track target-ship drops and calculate the drop rate per target-node arrival
- Automatically save and restore sessions and sortie records

Records are stored in poi's application data directory.

## Installation

Enter `poi-plugin-drop-counter` in poi's plugin settings and click the install button, or run:

```bash
cd ~/Library/Application\ Support/poi/plugins
npm install poi-plugin-drop-counter
```

After installation, enable **Drop Counter** in poi's plugin settings.

## Development

The Nix development environment includes Node.js 24 and go-task.

```bash
nix develop

# With direnv
direnv allow
```

```bash
npm test          # Pure-logic tests; no dependencies or running poi instance required

# Link the plugin to poi
npm link
cd ~/Library/Application\ Support/poi/plugins && npm link poi-plugin-drop-counter
```

## Publishing

Log in to npm and commit all changes on the `main` branch first. Pass an unpublished version after `--`.

```bash
npm login
task publish -- 0.1.1
```

The publish task runs the tests, creates a release commit and a `v0.1.1`-style tag, publishes the package to npm, and then pushes the commit and tag to GitHub.

If publishing fails after `npm version`, the release commit and tag remain in the local repository. Resolve the problem, rerun `npm publish --access public`, and push the commit and tag after publication succeeds.

## Documentation

- [TODO.md](https://github.com/KOU050223/poi-plugin-drop-counter/blob/main/TODO.md) — current progress (Japanese)
- [docs/plan.md](https://github.com/KOU050223/poi-plugin-drop-counter/blob/main/docs/plan.md) — implementation plan (Japanese)
- [docs/research.md](https://github.com/KOU050223/poi-plugin-drop-counter/blob/main/docs/research.md) — research notes (Japanese)

## Reference

[Official poi plugin documentation](https://dev.poi.moe/docs/plugin/introduction)
