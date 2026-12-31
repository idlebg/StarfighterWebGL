"""Static dev server for the demo with caching disabled, so a reload always runs the current scripts.

    python tools/serve.py [port]      # binds 127.0.0.1, serves the folder this script is in (its project root)
    -> http://localhost:<port>/demo/index.html
    python tools/serve.py --lan       # also for a phone or another computer in the same house: prints the address to type there.
                                      # Only the folder demo/ is given out, and only while this runs; Windows may ask once whether to allow it

Default port: 8770.
A port that is already taken is refused (on Windows a second server would otherwise share it silently and the
browser would get either copy).

Same as `python -m http.server`, plus `Cache-Control: no-store` (plain http.server lets Chrome reuse stale .js).
made with ❤ by idlebg.com
"""
import functools
import http.server
import os
import posixpath
import socket
import sys
import urllib.parse

PORT = 8770


class NoCacheHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, must-revalidate')
        self.send_header('Expires', '0')
        super().end_headers()

    def log_message(self, fmt, *args):  # quiet: only errors
        if args and str(args[1]).startswith(('4', '5')):
            super().log_message(fmt, *args)


class GameOnlyHandler(NoCacheHandler):
    """--lan: the game and nothing else of the project"""
    def send_head(self):
        if not posixpath.normpath(urllib.parse.unquote(self.path.split('?')[0])).startswith('/demo/'):
            self.send_error(404)
            return None
        return super().send_head()


class OwnPortServer(http.server.ThreadingHTTPServer):
    """Refuses a port another server holds. SO_REUSEADDR on Windows lets two servers share one port, so it is off
    there and the port is claimed exclusively instead."""
    request_queue_size = 128            # a page asks for 170 files at once: with the usual 5 a busy computer refuses some of them
    if os.name == 'nt':
        allow_reuse_address = False

    def server_bind(self):
        if os.name == 'nt' and hasattr(socket, 'SO_EXCLUSIVEADDRUSE'):
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()


def main():
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    lan, words = '--lan' in sys.argv, [a for a in sys.argv[1:] if a != '--lan']
    port = int(words[0]) if words else PORT
    handler = functools.partial(GameOnlyHandler if lan else NoCacheHandler, directory=root)
    try:
        srv = OwnPortServer(('0.0.0.0' if lan else '127.0.0.1', port), handler)
    except OSError as e:
        sys.exit(f'port {port} is taken ({e.strerror or e}): another copy of the game is probably served there. '
                 f'Stop it, or use another port: python tools/serve.py <port>')
    with srv:
        print(f'serving {root} on http://localhost:{port}/demo/index.html (no-cache)', flush=True)
        if lan:
            for ip in sorted({a[4][0] for a in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET)}):
                print(f'  in the same house: http://{ip}:{port}/demo/index.html', flush=True)
        srv.serve_forever()


if __name__ == '__main__':
    import tool_help
    tool_help.start(__doc__)
    main()
