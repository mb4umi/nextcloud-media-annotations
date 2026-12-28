"""Create identical tar/ZIP runtime contents with normalized archive metadata."""
import gzip
import io
import os
from pathlib import Path
import subprocess
import tarfile
import zipfile

root = Path(__file__).resolve().parents[1]
stage = root / 'build/sign/mediaannotations'
if not (stage / 'js/mediaannotations-init.js').is_file():
    raise SystemExit('Stage production assets first: npm run release:package')
epoch = int(os.environ.get('SOURCE_DATE_EPOCH') or subprocess.check_output(['git', 'log', '-1', '--format=%ct'], cwd=root).decode().strip())
paths = [stage, *sorted(stage.rglob('*'))]
buffer = io.BytesIO()
with tarfile.open(fileobj=buffer, mode='w', format=tarfile.PAX_FORMAT) as archive:
    for path in paths:
        if path.is_symlink():
            raise SystemExit(f'Unexpected symlink: {path}')
        info = archive.gettarinfo(str(path), arcname=str(path.relative_to(stage.parent)))
        info.uid = info.gid = 0
        info.uname = info.gname = ''
        info.mtime = epoch
        info.mode = 0o755 if path.is_dir() else 0o644
        info.pax_headers = {}
        if path.is_file():
            with path.open('rb') as content:
                archive.addfile(info, content)
        else:
            archive.addfile(info)
output = root / 'build/mediaannotations.tar.gz'
output.write_bytes(gzip.compress(buffer.getvalue(), compresslevel=9, mtime=epoch))
zip_path = root / 'build/deploy/nextcloud-media-annotations.zip'
zip_path.parent.mkdir(parents=True, exist_ok=True)
with zipfile.ZipFile(zip_path, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
    for path in paths:
        if not path.is_file():
            continue
        info = zipfile.ZipInfo(str(path.relative_to(stage.parent)), date_time=(1980, 1, 1, 0, 0, 0))
        info.external_attr = 0o100644 << 16
        info.compress_type = zipfile.ZIP_DEFLATED
        archive.writestr(info, path.read_bytes(), compresslevel=9)
with tarfile.open(output) as tar, zipfile.ZipFile(zip_path) as zipped:
    tar_files = {p.name: tar.extractfile(p).read() for p in tar.getmembers() if p.isfile()}
    zip_files = {name: zipped.read(name) for name in zipped.namelist()}
    if tar_files != zip_files:
        raise SystemExit('ZIP/tar runtime contents differ')
    if any('/node_modules/' in p or p.endswith('.map') or '/.git/' in p for p in tar_files):
        raise SystemExit('Development artifacts in runtime package')
print(f'Created and verified {output.relative_to(root)} and {zip_path.relative_to(root)}')
