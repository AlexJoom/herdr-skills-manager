#!/usr/bin/env node
// Record one example frame by frame on the virtual clock, as PNG files for ffmpeg.
//   node scripts/record-frames.mjs <preview-url> <example> <out-dir> [--width 1280] [--fps 30] [--until <mark>] [--max 40]
// The page is opened with ?embed=<example>, which installs the virtual clock; playback is
// paused and the clock is stepped by hand, so every frame is exact and nothing drops.
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { launch } from './browser.mjs'

const [base, name, out, ...rest] = process.argv.slice(2)
const opt = (k, d) => { const i = rest.indexOf(`--${k}`); return i >= 0 ? rest[i + 1] : d }
const width = Number(opt('width', 1280)), fps = Number(opt('fps', 30)), until = opt('until', 'loop'), max = Number(opt('max', 40))
mkdirSync(out, { recursive: true })

const browser = await launch()
const page = await browser.newPage({ viewport: { width, height: 900 }, deviceScaleFactor: 2 })
await page.goto(`${base}/?embed=${name}`)
await page.waitForSelector('#example .ss-stage')
await page.evaluate(() => document.fonts.ready)
// Visible, paused: from here time only moves when we step it.
await page.evaluate(() => window.postMessage({ type: 'stageshow:control', visible: true, playing: false }, location.origin))
await page.waitForTimeout(300)
const stage = page.locator('#example .ss-stage').first()
const per = Math.round(60 / fps) // the clock steps at 60 fps
let n = 0
for (; n < max * fps; n++) {
  await stage.screenshot({ path: join(out, `f${String(n).padStart(5, '0')}.png`) })
  const mark = await page.evaluate(async (k) => { await window.__stageshow.clock.step(k); return document.querySelector('#example .ss-stage')?.dataset.mark }, per)
  if (mark !== globalThis.__last) { console.log(`mark ${mark} at frame ${n + 1}`); globalThis.__last = mark }
  if (mark === until) { n++; await stage.screenshot({ path: join(out, `f${String(n).padStart(5, '0')}.png`) }); break }
}
console.log(`${n + 1} frames at ${fps} fps (${((n + 1) / fps).toFixed(2)} s) -> ${out}`)
await browser.close()
