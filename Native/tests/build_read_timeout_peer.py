"""Build an isolated test executable from a completed POSIX Ninja build."""
from pathlib import Path
import argparse
import shlex
import subprocess

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--live', action='store_true', help='Use real model calls except for the injected timeout')
args = parser.parse_args()
stub = Path(__file__).resolve().with_name('posix_read_timeout_peer.hpp')
commands = subprocess.check_output(['ninja', '-t', 'commands', 'Native/xmind'], text=True).splitlines()
compile_args, = [shlex.split(line) for line in commands if ' -c ' in line and line.endswith('/posix_agent.cpp')]
link = shlex.split(commands[-1])
if link[:2] != [':', '&&'] or link[-2:] != ['&&', ':']:
    raise SystemExit('Unsupported Ninja link command')
link = link[2:-2]
if link[link.index('-o') + 1] != 'Native/xmind':
    raise SystemExit('Unexpected program output')
target = 'Native/xmind-timeout-peer' + ('-live' if args.live else '')
original = compile_args[compile_args.index('-o') + 1]
flags = compile_args[:compile_args.index('-MD')]
if args.live:
    flags.append('-DXMIND_LIVE_READ_TIMEOUT')
subprocess.run(flags + ['-include', str(stub), '-o', target+'.o', '-c', compile_args[-1]], check=True)
link[link.index(original)] = target+'.o'
link[link.index('-o') + 1] = target
subprocess.run(link, check=True)
