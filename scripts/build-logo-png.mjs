/**
 * Draws public/on-air/logo-colour.png and logo-white.png: the Eye TV logo that Mux can stamp into live video.
 * Only needed when the logo changes:  node scripts/build-logo-png.mjs <montserrat.woff2>
 */
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright'

const font = readFileSync(process.argv[2]).toString('base64')
const src = readFileSync('src/components/Logo.tsx', 'utf8')
const [eye, pupil] = [...src.matchAll(/ d="([^"]+)"/g)].map((m) => m[1])
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {})
for (const look of ['colour', 'white']) {
  const page = await browser.newPage({ viewport: { width: 1200, height: 400 } })
  await page.setContent(`<style>@font-face{font-family:M;font-weight:100 900;src:url(data:font/woff2;base64,${font})}
    body{margin:0;background:transparent}#b{display:inline-flex;align-items:center;gap:.5em;font:500 72px/1.2 M;color:#fff}
    .t{border-radius:.55em;${look === 'colour' ? 'background:linear-gradient(145deg,#ff2a1d,#b30c08)' : ''}}
    svg{display:block;box-sizing:border-box;width:2.5em;height:2.5em;padding:${look === 'colour' ? '.38em' : '0'}}
    b{font-weight:800;font-size:1.25em;letter-spacing:-.01em;white-space:nowrap}i{font-style:normal;font-weight:500}</style>
    <div id="b"><span class="t"><svg viewBox="0 -4 48 48" fill="none" stroke="#fff"><path d="${eye}" stroke-width="2.6" stroke-linejoin="round"/><path d="${pupil}" stroke-width="2.2" stroke-linecap="round"/></svg></span><b>EYE <i>TV</i></b></div>`)
  await page.evaluate(() => document.fonts.ready)
  const box = await page.locator('#b').boundingBox()
  await page.locator('#b').screenshot({ path: `public/on-air/logo-${look}.png`, omitBackground: true })
  console.log(look, `${(box.width / 72).toFixed(2)}em wide`)
}
await browser.close()
