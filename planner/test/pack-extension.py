"""Rebuilds planmint-new-tab.zip: the planner itself plus extension/. Run after changing any of them,
and raise the version in extension/manifest.json before sending it to the Chrome Web Store."""
import pathlib, re, zipfile
root = pathlib.Path(__file__).resolve().parent.parent
app = ['app.mjs', 'logic.mjs', 'words.mjs', 'home.mjs', 'sounds.mjs', 'tour.mjs', 'bridge.mjs', 'account-ui.mjs', 'styles.css', 'icon.svg']
files = {f: (root / f).read_bytes() for f in app}
files |= {f'fonts/{f.name}': f.read_bytes() for f in (root / 'fonts').iterdir()}
files |= {f.name: f.read_bytes() for f in (root / 'extension').iterdir()}
# The website's link-preview and home-screen tags mean nothing inside an extension.
files['index.html'] = re.sub(r'<(meta property="og:|link rel="(apple-touch-icon|manifest)").*\n', '', (root / 'index.html').read_text()).encode()
with zipfile.ZipFile(root / 'planmint-new-tab.zip', 'w', zipfile.ZIP_STORED) as z:
    for name in sorted(files):
        z.writestr(zipfile.ZipInfo(name, (2026, 1, 1, 0, 0, 0)), files[name])
