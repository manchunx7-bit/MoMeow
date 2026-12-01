"""Package the Windows binary and its matching, version-pinned Scoop manifest."""
from hashlib import sha256
import json
from pathlib import Path
import re
import sys
from zipfile import ZIP_DEFLATED, ZipFile


def main(binary, output, repo, tag):
    if not re.fullmatch(r'[\w.-]+/[\w.-]+', repo) or not re.fullmatch(r'v\d+\.\d+\.\d+', tag):
        raise ValueError('Expected a GitHub repository and a vX.Y.Z tag')
    if binary.name != 'MoyuPals.exe' or not binary.is_file():
        raise ValueError('Expected the Windows release binary')
    output.mkdir(parents=True, exist_ok=True)
    archive = output / f'MoyuPals-{tag}-windows-x64.zip'
    with ZipFile(archive, 'w', compression=ZIP_DEFLATED) as bundle:
        bundle.write(binary, 'MoyuPals.exe')
        for source in ('LICENSE', 'THIRD-PARTY-NOTICES.md', 'public/sumi-sound-credits.txt',
                       'public/panel-fonts/InstrumentSerif-OFL.txt', 'public/panel-fonts/YoungSerif-OFL.txt'):
            bundle.write(source, source)
    home = f'https://github.com/{repo}'
    manifest = {
        'version': tag[1:], 'description': 'MoyuPals desktop cats by Mach',
        'homepage': home, 'license': 'MIT',
        'architecture': {'64bit': {'url': f'{home}/releases/download/{tag}/{archive.name}',
                                   'hash': sha256(archive.read_bytes()).hexdigest()}},
        'bin': 'MoyuPals.exe', 'shortcuts': [['MoyuPals.exe', 'MoyuPals']],
    }
    (output/'moyupals.json').write_text(json.dumps(manifest, indent=2)+'\n', encoding='utf-8')


if __name__ == '__main__':
    main(Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3], sys.argv[4])
