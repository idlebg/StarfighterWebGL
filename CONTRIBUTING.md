# Help to make it better

Bug reports, ideas, pull requests and forks are welcome. Three ways, from small to large.

## 1. Report a fault

[Open an issue](https://github.com/idlebg/StarfighterWebGL/issues/new/choose). The form asks for the five things that help most:

- the **version** (HELP, page ABOUT; or press `F3`, first line),
- **browser and system** (Firefox 140 on Windows 11, for example),
- the **device**: the graphics card of a computer, or which phone or tablet; and the quality you play on (LOW, HIGH, ULTRA),
- the **mission or map**, and which way you play (MODERN, CLASSIC, ORIGINAL 1995),
- what you did, what happened, what you expected. A picture helps (`J` saves one).

Reports from machines I do not have are worth the most: a real gamepad, Firefox, Safari, AMD graphics, laptops, phones and tablets. Hardly any of
it was tried: one phone for an evening, and the graphics chip of an office computer by a program.

## 2. Send a change

Fork, change, open a pull request. Good to know before you start:

- **I take changes over by hand.** The game is made in a workspace of its own, and this repository is written from it with every release. So
  your pull request is not merged with the button: I bring the change over, run all tests, put your name into the changelog and into
  `CREDITS.md`, and close the request with a link to the release that has it.
- One subject for each request, and a sentence that says why.
- `node tests/run_all.js` should end with `0 failed`. In your fork GitHub can run it too, when you start it: tab *Actions*, *tests*, *Run workflow*.
- The rules of the old game stay exact. What plays differently becomes an option. The short list of rules is in [AGENTS.md](AGENTS.md).
- Only your own work, or work under a free licence with its author named. **Nothing of the original game's art, sound or texts.** Your change
  comes under the [MIT licence](LICENSE), like the rest of the new code.

Not sure whether something fits? Open an issue and ask first. Worth doing: [docs/dev/TASKS.md](docs/dev/TASKS.md).

## 3. Make your own

Fork it and go your own way: other missions, other ships, a whole other game on the same engine. Keep [LICENSE](LICENSE), [NOTICE.md](NOTICE.md)
and [CREDITS.md](CREDITS.md), and give your fork a name of its own.

```
git clone https://github.com/YOUR_NAME/StarfighterWebGL
cd StarfighterWebGL
node tests/run_all.js
python tools/serve.py
```

There is nothing to install: Node 22 or newer runs the tests, Python 3 the small web server. Then open http://localhost:8770/demo/index.html, or
just double-click `demo/index.html`.

**With an AI tool.** The repository is prepared for it: `AGENTS.md` tells any agent what to read, which rules hold and how to prove a change;
`CLAUDE.md` loads it in Claude Code. Start the tool in the folder of your fork and begin with something like this:

```
Read AGENTS.md. Run node tests/run_all.js and tell me the result.
Then make the vapour trails of hard turns last twice as long, show me a picture of it
from the running game, and run the tests again.
```

After that, take a task from `docs/dev/TASKS.md`: each one says when it is done.
