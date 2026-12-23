"""Rebuilds planmint-new-tab.zip from extension/. Run after changing anything in there."""
import pathlib, zipfile
root = pathlib.Path(__file__).resolve().parent.parent
with zipfile.ZipFile(root / 'planmint-new-tab.zip', 'w', zipfile.ZIP_STORED) as z:
    for f in sorted((root / 'extension').iterdir()):
        z.writestr(zipfile.ZipInfo(f.name, (2026, 1, 1, 0, 0, 0)), f.read_bytes())
