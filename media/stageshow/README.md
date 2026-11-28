# Demo animation

`../demo.mp4` (1920×1080, 17.2 s loop), `../demo.gif` (960 wide, 15 fps) and `../poster.jpg` are an
animated illustration of Skills Manager, built with Stageshow, a set of React components for product
animations. It is not a screen recording of Herdr: the space "storefront" is fictional.

Beats: `Ctrl+Shift+P`, "skills", the palette entry opens the dialog; Your pinned skills, security-audit
"never here"; "web" in All skills, webapp-testing pinned and it slides into the pinned list; **Run** on
security-audit, a toast, Claude Code starts the skill; `/clear` and the loop starts again.

## Make it again

1. Copy `index.tsx` and `skm.css` into the Stageshow kit's `examples/skills-manager/` folder and start
   its preview: `npx vite playground --config playground/vite.config.ts --port 5199`.
2. Check it: `node scripts/film.mjs "http://127.0.0.1:5199/?capture=skills-manager" --select '#example' --every 1000 --count 20 --gate`
   must end with `rehearsal passed`.
3. Copy `record-frames.mjs` to the kit's `scripts/` and record frame by frame on the virtual clock
   (2× scale, so the 960×540 stage gives 1920×1080 PNGs):
   `node scripts/record-frames.mjs http://127.0.0.1:5199 skills-manager <out> --max 21.5 --until none`.
   It prints `mark open at frame N` twice; the loop is the frames from 0 to the difference (515 now).
4. Encode:

```sh
ffmpeg -framerate 30 -i <out>/f%05d.png -frames:v 515 -c:v libx264 -pix_fmt yuv420p -crf 20 -preset slow -movflags +faststart ../demo.mp4
ffmpeg -i <out>/f00130.png -q:v 3 ../poster.jpg
ffmpeg -i ../demo.mp4 -vf "fps=15,scale=960:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle" -loop 0 ../demo.gif
```
