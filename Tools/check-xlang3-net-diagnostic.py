"""Verify the reviewed xlang3 test driver without opening a port or starting a child."""
from hashlib import sha256
from pathlib import Path
import sys
from types import SimpleNamespace
from unittest.mock import MagicMock, patch


def check(main, expected, code, output, status):
    trace = []
    process = MagicMock()

    def poll():
        started = "client" in trace
        trace.append("sample" if started else "startup")
        return status if started else None

    def client(*args, **kwargs):
        trace.append("client")
        return SimpleNamespace(returncode=code, stdout="\n".join(output) + "\n", stderr="sample")

    process.poll.side_effect = poll
    process.terminate.side_effect = lambda: trace.append("terminate")
    process.stdout.read.side_effect = process.stderr.read.side_effect = AssertionError("blocking read")
    failed = code != 0 or output != expected
    with patch("subprocess.Popen", return_value=process), patch("subprocess.run", side_effect=client), \
            patch("socket.create_connection", return_value=MagicMock()):
        try:
            main()
        except RuntimeError as error:
            assert failed
            assert str(error) == (
                f"net client failed ({code})\nexpected={expected!r}\nactual={output!r}"
                f"\nstderr=sample\nserver_status={status!r}"
            )
        else:
            assert not failed
    assert trace == (["startup", "client"] + ["sample"] * (2 if failed else 1)
                     + (["terminate"] if status is None else []))
    if status is None:
        process.wait.assert_called_once_with(timeout=5)
    process.kill.assert_not_called()


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("Run without -O to enable assertions")
    path = Path(sys.argv[1])
    source = path.read_bytes()
    # Only execute the reviewed one-line change to this exact benchmark revision.
    if sha256(source).hexdigest() != "5a72a3b4a1d3b8818e4a7f2cecd80beb6b5fb0b5982eb5b1ecafb977a1cc69be":
        raise SystemExit("Unexpected driver revision")
    module = {"__file__": str(path), "__name__": "verified_driver"}
    exec(compile(source, str(path), "exec"), module)
    expected = module["EXPECTED"]
    mismatch = ["False", "0", ""]
    for code, output, status in [(0, expected, None), (1, expected, None), (1, mismatch, -10),
                                 (0, mismatch, 1), (0, mismatch, 0)]:
        check(module["main"], expected, code, output, status)
    print("Verified five driver paths including exit-only and output-only failures")
