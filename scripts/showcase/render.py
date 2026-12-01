"""Render the README films using the project's Vite server, Chromium and FFmpeg.

npm run dev, then python scripts/showcase/render.py --url http://127.0.0.1:1420
Dependencies: Python Playwright, Chromium (or --browser executable), and ffmpeg.
"""
import argparse
import base64
from pathlib import Path
import subprocess
import tempfile
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
FPS = 20
DURATIONS = {'laser': 4.9, 'fish': 5.2, 'typing': 4.8}

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--url', default='http://127.0.0.1:1420')
    parser.add_argument('--browser', help='Path to Chrome/Chromium')
    parser.add_argument('--output', type=Path, default=ROOT/'docs/media')
    args = parser.parse_args()
    if urlparse(args.url).hostname not in ('127.0.0.1', 'localhost', '::1'):
        parser.error('Use the local project dev server')
    args.output.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as pw, tempfile.TemporaryDirectory(prefix='moyupals-frames-') as tmp:
        browser = pw.chromium.launch(executable_path=args.browser)
        for key, seconds in DURATIONS.items():
            page = browser.new_page(viewport={'width':768,'height':380})
            page.goto(args.url.rstrip('/')+'/gallery.html?only=showcase', wait_until='networkidle')
            page.evaluate('''async key => {
              let seed=19841207; Math.random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
              const {makeShowcase}=await import('/scripts/showcase/scenes.js');
              const canvas=document.createElement('canvas');document.body.replaceChildren(canvas);
              const draw=makeShowcase(canvas,key);let step=0;
              window.renderNext=()=>{for(let i=0;i<3;i++,step++)draw(step/60,1/60);return canvas.toDataURL('image/png').split(',')[1];};
            }''',key)
            pattern = str(Path(tmp)/(key+'-%03d.png'))
            for n in range(round(seconds*FPS)):
                Path(pattern % n).write_bytes(base64.b64decode(page.evaluate('renderNext()')))
            page.close()
            out = args.output/(key+'.gif')
            subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-y','-framerate',str(FPS),'-i',pattern,
                '-filter_complex','[0:v]split[x][y];[x]palettegen=max_colors=256:stats_mode=full:reserve_transparent=1[p];[y][p]paletteuse=dither=bayer:bayer_scale=3:diff_mode=rectangle',
                '-loop','0',str(out)],check=True)
            print(f'{key}: {round(seconds*FPS)} frames, {out.stat().st_size:,} bytes',flush=True)
        browser.close()

if __name__ == '__main__':
    main()
