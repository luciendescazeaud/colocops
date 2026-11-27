# Régénère les icônes depuis la marque ci-dessous (Chrome headless, macOS). Usage : python3 dev/mkicons.py public
import os, subprocess, sys
OUT = sys.argv[1]            # dossier public/
TMP = os.path.dirname(os.path.abspath(__file__))
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"

# Marque (balai + COLOCOPS + ™) dans un repère 100x100
MARK = '''<g transform="translate(4 0)">
<path d="M60 14 47 44" stroke="#fff" stroke-width="5" stroke-linecap="round"/>
<path d="M37 42l20 7-5 19-23-9z" fill="#7c3aed" stroke="#7c3aed" stroke-width="3" stroke-linejoin="round"/>
<path d="M34 52l17 6M32 58l16 6" stroke="#c4b5fd" stroke-width="2.5" stroke-linecap="round"/>
</g>
<text x="50" y="86" text-anchor="middle" font-size="11.5" font-weight="800" letter-spacing="1.5" fill="#fff" font-family="Inter, -apple-system, Helvetica, Arial, sans-serif">COLOCOPS</text>
<text x="80" y="22" font-size="9" font-weight="800" fill="#facc15" font-family="Inter, -apple-system, Helvetica, Arial, sans-serif">™</text>'''

def svg(rounded, scale=1.0):
    bg = '<rect width="100" height="100" rx="23" fill="#111827"/>' if rounded else '<rect width="100" height="100" fill="#111827"/>'
    off = 50 * (1 - scale)
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">{bg}<g transform="translate({off} {off}) scale({scale})">{MARK}</g></svg>'

# Source versionnée
open(os.path.join(OUT, "logo.svg"), "w").write(svg(True) + "\n")

jobs = [
    ("icon-192.png", 192, svg(True)),             # any (coins arrondis)
    ("icon-512.png", 512, svg(True)),             # any
    ("icon-maskable-512.png", 512, svg(False, 0.78)),  # maskable : contenu dans la zone sûre
    ("apple-touch-icon.png", 180, svg(False, 0.92)),   # iOS arrondit lui-même, fond plein
]
for name, size, s in jobs:
    html = os.path.join(TMP, f"_{name}.html")
    open(html, "w").write(f'<!doctype html><html><head><style>html,body{{margin:0;background:transparent}}svg{{display:block;width:{size}px;height:{size}px}}</style></head><body>{s}</body></html>')
    out = os.path.join(OUT, name)
    subprocess.run([CHROME, "--headless=new", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=1",
                    "--default-background-color=00000000", f"--window-size={size},{size}", f"--screenshot={out}", "file://" + html],
                   check=True, capture_output=True, timeout=60)
    print(name, os.path.getsize(out))
