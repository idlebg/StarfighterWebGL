"""tool_help.py - the Python tools of this folder answer --help (or -h) with the text at their head, and do nothing else then.

    if __name__ == '__main__':
        import tool_help
        tool_help.start(__doc__)

It also keeps a tool alive whose output goes into a pipe or a file that does not know every character (Windows). The tools for node do the
same through page_driver.js.
made with ❤ by idlebg.com
"""
import sys


def start(text):
    for out in (sys.stdout, sys.stderr):
        if hasattr(out, 'reconfigure'):
            out.reconfigure(errors='replace')
    if {'-h', '--help'} & set(sys.argv[1:]):
        print((text or 'This tool has no text at its head.').strip())
        sys.exit(0)


if __name__ == '__main__':
    start(__doc__)
    print(__doc__.strip())
