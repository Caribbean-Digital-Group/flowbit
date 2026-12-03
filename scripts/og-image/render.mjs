// Renderiza scripts/og-image/og-image.html a public/og-image.jpg (1200×630).
// Uso: npm run og:image  — requiere el Chromium de Playwright (npx playwright install chromium).
// X, WhatsApp y Facebook guardan la imagen en caché por URL: si cambia, renombra el archivo
// (og-image-v2.jpg…) y actualiza ogImageUrl en nuxt.config.ts. WhatsApp ignora imágenes > ~300 KB.
import { chromium } from 'playwright'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { dirname, resolve } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))
const source = resolve(here, 'og-image.html')
const target = resolve(here, '../../public/og-image.jpg')

const browser = await chromium.launch()
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 })
  await page.goto(pathToFileURL(source).href)
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: target, type: 'jpeg', quality: 90 })
  console.info(`og-image generada en ${target}`)
} finally {
  await browser.close()
}
