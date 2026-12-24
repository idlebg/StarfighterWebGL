# Starfighter WebGL: Claude Code

@AGENTS.md

The line above loads `AGENTS.md`, the guide for every AI tool. Only what is special to Claude Code stands here.

- Read one row of the table *What to read*, not all of them: the notes are long, and every task needs few of them.
- Subagents load this file too. Give them the files and sections they need, and let two of them never write the same file.
- To see the game, use `tools/page_driver.js` or `tools/screens.py` and look at the picture they write. A browser pane that is hidden draws
  two to four pictures a second: never measure speed there.
- A change is done when `node tests/run_all.js` is green and you have looked at the result.
