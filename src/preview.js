// Link preview: title, photo, price and store name for a product URL.
// Two free, CORS-enabled readers run in parallel and their results are merged:
//   Microlink  — fast, good Open Graph data, but blocked by Amazon and some stores.
//   Jina Reader — renders the page in a real browser, so it gets through to Amazon and exposes the price.

const BLOCKED = /access denied|robot check|just a moment|attention required|captcha|are you a human|page not found|\b40[34]\b|not available/i
const PRICE = /\$\s?(\d{1,3}(?:,\d{3})+(?:\.\d{2})?|\d+(?:\.\d{2})?)/
const PRICE_LINE = /^\s*\$(\d[\d,]*\.\d{2})\s*$/m

const toNumber = (s) => {
  const n = Number(String(s).replace(/[^\d.]/g, ''))
  return n > 0 ? n : null
}

export function hostOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return null
  }
}

export const faviconFor = (url) => {
  const host = hostOf(url)
  return host ? `https://www.google.com/s2/favicons?domain=${host}&sz=64` : null
}

function storeName(host) {
  const parts = host.split('.')
  const root = parts.length > 2 && parts.at(-2).length <= 3 ? parts.at(-3) : parts.at(-2)
  return root.charAt(0).toUpperCase() + root.slice(1)
}

// Amazon search links carry long tracking tails; the bare product URL reads more reliably.
export function tidyUrl(url) {
  const asin = /amazon\.[a-z.]+$/.test(hostOf(url) || '') && url.match(/\/(?:dp|gp\/product)\/([A-Z0-9]{10})/)
  return asin ? `https://${new URL(url).hostname}/dp/${asin[1]}?th=1&psc=1` : url
}

// "Amazon.com | La Sportiva Nepal EVO GTX Boots | Hiking Boots" -> "La Sportiva Nepal EVO GTX Boots"
function cleanTitle(title, host) {
  if (!title || BLOCKED.test(title)) return null
  const store = storeName(host).toLowerCase()
  const parts = title
    .split(/\s+[|–—:]\s+|\s+-\s+|:\s+(?=[A-Z])/)
    .map((p) => p.trim())
    .filter((p) => p && !p.toLowerCase().replace(/\.com$/, '').includes(store))
  const best = parts.sort((a, b) => b.length - a.length)[0] || title
  return best.replace(/^Amazon\.com\s*[:|]\s*/i, '').trim()
}

const words = (s) => new Set(s.toLowerCase().match(/[a-z0-9]{3,}/g) || [])

// Picks the page image whose alt text best matches the product name.
function imageFromContent(content, title) {
  const want = words(title || '')
  let best = null
  for (const [, alt, src] of content.matchAll(/!\[([^\]]*)\]\((https?:\/\/[^)\s]+)\)/g)) {
    if (/\.(svg|gif)(\?|$)|sprite|logo|icon|badge/i.test(src)) continue
    const score = [...words(alt.replace(/^Image \d+:?/, ''))].filter((w) => want.has(w)).length
    if (score >= 2 && (!best || score > best.score)) best = { src, score }
  }
  return best?.src || null
}

// First price shown after the product name, preferring one that stands alone on its line.
function priceFromContent(content, title) {
  const anchor = title ? content.indexOf(title.slice(0, 24)) : -1
  const body = anchor > 0 ? content.slice(anchor) : content
  const m = body.match(PRICE_LINE) || body.match(PRICE) || content.match(PRICE)
  return m ? toNumber(m[1]) : null
}

async function viaMicrolink(url, host) {
  const res = await fetch(`https://api.microlink.io/?url=${encodeURIComponent(url)}`, { signal: AbortSignal.timeout(20000) })
  const json = await res.json()
  if (json.status !== 'success') throw new Error('microlink failed')
  const d = json.data
  const title = cleanTitle(d.title, host)
  if (!title) throw new Error('microlink blocked')
  const price = `${d.title || ''} ${d.description || ''}`.match(PRICE)
  return { title, image: d.image?.url || null, site: d.publisher || null, price: price ? toNumber(price[1]) : null }
}

async function viaJina(url, host) {
  const res = await fetch(`https://r.jina.ai/${url}`, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(45000) })
  const json = await res.json()
  const d = json.data
  const title = cleanTitle(d?.title, host)
  if (!title) throw new Error('jina blocked')
  const meta = d.metadata || {}
  const content = d.content || ''
  return {
    title,
    metaImage: meta['og:image'] || meta['twitter:image'] || null,
    contentImage: imageFromContent(content, title),
    price: toNumber(meta['product:price:amount'] || meta['og:price:amount'] || '') || priceFromContent(content, title),
    site: meta['og:site_name'] || null,
  }
}

export async function fetchPreview(rawUrl) {
  const url = tidyUrl(rawUrl)
  const host = hostOf(url)
  const [m, j] = (await Promise.allSettled([viaMicrolink(url, host), viaJina(url, host)])).map((r) => (r.status === 'fulfilled' ? r.value : null))
  if (!m && !j) throw new Error('No preview')
  return {
    title: m?.title || j?.title || null,
    image: m?.image || j?.metaImage || j?.contentImage || null,
    price: j?.price || m?.price || null,
    site: m?.site || j?.site || storeName(host),
  }
}
