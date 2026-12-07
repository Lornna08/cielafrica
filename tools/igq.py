"""Instagram-ready copies of the planner's pictures.

Instagram shrinks anything wider than 1080 px itself when a post comes in through the API, and its
shrinking is soft (text and edges go blurry). Handing it a picture that is already exactly 1080 px
wide, sharpened a touch and saved at high quality with full colour detail (4:4:4), keeps posts as
crisp as the originals. The same copies are what the planner's Download / Save hands over. Run after adding or changing designs:

    python3 tools/igq.py          # makes assets/ig/q/<folder>/<name>.jpg and data/ig-q.json

The server (lib/hq/instagram.js) sends these copies to Instagram whenever one exists.
"""
import json, os, sys
from PIL import Image, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(ROOT)
doc = json.load(open('data/ig-designs.json'))
srcs = sorted({s.split('?')[0] for z in doc['items'] for s in (z.get('src') or []) if s.startswith('/assets/ig/')})
done = []
for s in srcs:
    f = s.lstrip('/')
    if not os.path.exists(f): continue
    parts = f.split('/')                      # assets/ig/<folder>/<name>
    out = os.path.join('assets/ig/q', parts[2], parts[-1].rsplit('.', 1)[0] + '.jpg')
    if os.path.exists(out) and os.path.getmtime(out) >= os.path.getmtime(f) and '--all' not in sys.argv:
        done.append(s); continue
    os.makedirs(os.path.dirname(out), exist_ok=True)
    im = Image.open(f).convert('RGB')
    if im.width > 1080:
        # two steps: a box average first (it melts the source's JPEG blocks and colour fringes), then Lanczos to size
        if im.width >= 2160: im = im.reduce(im.width // 1080 if im.width % 1080 == 0 else 2)
        if im.width != 1080: im = im.resize((1080, round(im.height * 1080 / im.width)), Image.LANCZOS)
        im = im.filter(ImageFilter.UnsharpMask(radius=0.7, percent=55, threshold=1))
    im.save(out, 'JPEG', quality=97, subsampling=0, optimize=True)
    done.append(s)
json.dump(done, open('data/ig-q.json', 'w'), indent=0)
print(len(done), 'pictures ready for Instagram')
