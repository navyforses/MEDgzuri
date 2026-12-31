"""Reproduce the exact captured MedGzuri v043 Worker. Local only, no deployment."""
from pathlib import Path
from hashlib import sha256
import argparse
import os

SITE = '842beb03c92e64fa561d6c00bb81cbacc42a2f6f9b7e0e2fa758842ddef4ca35'
API = '63961be65fe81bf7986c484523738f560e14539e16031b3636f591393bdddbc7'
TEMPLATE = '69ecf0c680f0b7318862f400e280f5d3aff4e53b5040cca35957b5f40408cf4b'
MARKER = b'__HANDOFF_SUPABASE_PUBLISHABLE_KEY__'
HERE = Path(__file__).resolve().parent


def checked_bytes(filename, expected):
    value = (HERE / filename).read_bytes()
    if sha256(value).hexdigest() != expected:
        raise SystemExit('Unexpected SHA-256 for ' + filename)
    return value


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, help='New private .mjs file outside the repository. Omit for an in-memory check.')
    args = parser.parse_args()
    redacted = checked_bytes('site.mjs', TEMPLATE)
    checked_bytes('api.mjs', API)
    if redacted.count(MARKER) != 1:
        raise SystemExit('Template marker count differs.')
    supplied = os.environ.get('SUPABASE_PUBLISHABLE_KEY', '')
    if not supplied or not supplied.isascii():
        raise SystemExit('Provide the historical SUPABASE_PUBLISHABLE_KEY via the process environment.')
    materialized = redacted.replace(MARKER, supplied.encode('ascii'), 1)
    if sha256(materialized).hexdigest() != SITE:
        raise SystemExit('The reconstructed source does not match the captured version. No output written.')
    if args.output is not None:
        dst = args.output.expanduser().absolute()
        parent = dst.parent.resolve(strict=True)
        dst = parent / dst.name
        if dst.suffix != '.mjs' or parent == HERE or HERE in parent.parents:
            raise SystemExit('Use a new private .mjs file outside the handoff folder.')
        if any((folder / '.git').exists() for folder in (parent, *parent.parents)):
            raise SystemExit('Use a private destination outside any Git repository.')
        if os.name != 'posix':
            raise SystemExit('File creation requires POSIX file permissions. Use the in-memory check or a POSIX host.')
        fd = os.open(dst, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
        with os.fdopen(fd, 'wb') as stream:
            stream.write(materialized)
        if sha256(dst.read_bytes()).hexdigest() != SITE:
            raise SystemExit('Output verification failed.')
        print('Private Worker file written and verified.')
    print('Verified original site and API SHA-256 values.')


if __name__ == '__main__':
    main()
