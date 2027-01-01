"""Run with xlang3 and a staged xMind package. No browser or listener starts."""
import sys

# The package manifest covers the entire runtime directory, including any
# newly created files. Import the deployed modules without writing caches.
sys.dont_write_bytecode = True
package = sys.argv[1].replace('\\', '/')
sys.path.insert(0, package + '/stdlib')
sys.path.insert(0, package + '/modules')
sys.path.insert(0, sys.argv[2])

import asyncio
import json
from pathlib import Path
import xmind_web
from xmind_web import BrowserApp, Request

if Path(xmind_web.__file__).resolve() != (Path(sys.argv[2]) / 'xmind_web.py').resolve():
    raise RuntimeError('The adapter was not loaded from the requested source directory')


class Result:
    def Ready(self):
        return True

    def Streaming(self):
        return False

    def Status(self):
        return 200

    def Body(self):
        return '{}'

    def Close(self):
        pass


class Recorder:
    def __init__(self):
        self.calls = []
        self.bodies = []

    def RequestAsync(self, method, target, headers, body, owner):
        if owner or not headers.get('Authorization', '').startswith('View '):
            raise ValueError('Browser request lost its view session')
        self.calls.append((method, target, headers.get('X-XMind-Workspace')))
        self.bodies.append(body)
        return Result()


async def exercise():
    recorder = Recorder()
    origin = 'http://127.0.0.1:48123'
    view = BrowserApp(recorder, origin, package + '/assets')
    token = 'a' * 64 + '.' + 'b' * 64
    windows = 'windows-local-file-v1:0123456789abcdef:' + 'a1' * 16
    posix = 'posix-local-file-v1:12:34'
    for method, target in [('GET', '/v1/sessions'), ('POST', '/v1/sessions'),
                           ('GET', '/v1/runs/active/events/stream')]:
        for identities in [[windows], [posix], [windows, windows], [windows, posix], [windows[:-1]], ['']]:
            headers = [(b'host', b'127.0.0.1:48123'), (b'origin', origin.encode()),
                       (b'content-type', b'application/json'), (b'sec-fetch-site', b'same-origin'),
                       (b'cookie', (view.cookie_name + '=' + token).encode())]
            for identity in identities:
                headers.append((b'x-xmind-workspace', identity.encode()))

            async def receive():
                return {'type': 'http.request', 'body': b'{}' if method == 'POST' else b'', 'more_body': False}

            scope = {'type': 'http', 'method': method, 'scheme': 'http', 'path': target,
                     'headers': headers, 'query_string': b'', 'raw_path': target.encode()}
            before = len(recorder.calls)
            response = await view.handle(Request(scope, receive))
            valid = identities == [windows] or identities == [posix]
            expected = [(method, target, identities[0])] if valid else []
            if response.status_code != (200 if valid else 400) or recorder.calls[before:] != expected:
                raise RuntimeError('Workspace header check failed for ' + method + ' ' + target +
                                   ' status ' + str(response.status_code))
    print('Workspace header transport passed for reads, writes and streams (18 cases)')
    target = '/ui/workspaces/storage'
    headers = [(b'host', b'127.0.0.1:48123'), (b'origin', origin.encode()),
               (b'content-type', b'application/json'), (b'sec-fetch-site', b'same-origin'),
               (b'cookie', (view.cookie_name + '=' + token).encode())]
    scope = {'type': 'http', 'method': 'POST', 'scheme': 'http', 'path': target,
             'headers': headers, 'query_string': b'', 'raw_path': target.encode()}
    paths = {'from': 'D:/old', 'to': 'D:/new'}
    for extra, valid in [({'confirmation': ''}, True), ({'confirmation': 'a' * 64}, True),
                         ({}, False), ({'confirmation': None}, False), ({'confirmation': 'b' * 63}, False),
                         ({'confirmation': 'g' * 64}, False), ({'confirmation': '', 'other': 'value'}, False)]:
        payload = json.dumps({**paths, **extra})

        async def receive_storage():
            return {'type': 'http.request', 'body': payload.encode(), 'more_body': False}

        before = len(recorder.calls)
        response = await view.handle(Request(scope, receive_storage))
        expected = [('POST', '/v1/workspaces/storage', None)] if valid else []
        if response.status_code != (200 if valid else 400) or recorder.calls[before:] != expected:
            raise RuntimeError('Unexpected storage transport status ' + str(response.status_code))
        if valid and recorder.bodies[-1] != payload:
            raise RuntimeError('Storage confirmation changed in transit')
    print('Storage review and confirmation transport passed (7 cases)')


asyncio.run(exercise())
