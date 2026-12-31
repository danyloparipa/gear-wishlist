import { useEffect, useMemo, useState } from 'react'
import { Check, ExternalLink, Loader2, Mountain, Plus, Trash2 } from 'lucide-react'

const STORAGE_KEY = 'summit-list-v1'

const PRIORITIES = [
  { value: 1, label: 'Must have' },
  { value: 2, label: 'Should have' },
  { value: 3, label: 'Nice to have' },
]

const CATEGORIES = [
  'Boots & footwear',
  'Clothing & layers',
  'Climbing hardware',
  'Safety',
  'Packs',
  'Sleep & shelter',
  'Cooking & water',
  'Navigation & light',
  'Other',
]

const money = (n) =>
  n.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY))
    if (saved && Array.isArray(saved.items)) return saved
  } catch {
    // corrupted storage: start fresh
  }
  return { budget: 1500, items: [] }
}

function toUrl(text) {
  const t = text.trim()
  if (!t || /\s/.test(t)) return null
  try {
    const u = new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`)
    return u.hostname.includes('.') ? u : null
  } catch {
    return null
  }
}

// Reads the page's title and preview image through Microlink (free, no key, CORS-enabled).
async function fetchPreview(url) {
  const res = await fetch(`https://api.microlink.io/?url=${encodeURIComponent(url)}`)
  const json = await res.json()
  if (json.status !== 'success') throw new Error('No preview')
  const d = json.data
  const priceMatch = `${d.title || ''} ${d.description || ''}`.match(/\$\s?(\d[\d,]*(?:\.\d{2})?)/)
  return {
    title: d.title || null,
    image: d.image?.url || d.logo?.url || null,
    site: d.publisher || null,
    price: priceMatch ? Number(priceMatch[1].replace(/,/g, '')) : null,
  }
}

export default function App() {
  const [state, setState] = useState(load)
  const [draft, setDraft] = useState({ text: '', price: '', priority: 1, category: CATEGORIES[0] })
  const [filter, setFilter] = useState('all')
  const { budget, items } = state

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  }, [state])

  const patchItem = (id, patch) =>
    setState((s) => ({
      ...s,
      items: s.items.map((it) => (it.id === id ? { ...it, ...(typeof patch === 'function' ? patch(it) : patch) } : it)),
    }))

  const removeItem = (id) => setState((s) => ({ ...s, items: s.items.filter((it) => it.id !== id) }))

  function addItem(e) {
    e.preventDefault()
    const text = draft.text.trim()
    if (!text) return
    const url = toUrl(text)
    const id = crypto.randomUUID()
    const item = {
      id,
      url: url ? url.href : null,
      title: url ? url.hostname.replace(/^www\./, '') : text,
      image: null,
      site: url ? url.hostname.replace(/^www\./, '') : null,
      price: Number(draft.price) || 0,
      priority: Number(draft.priority),
      category: draft.category,
      bought: false,
      loading: Boolean(url),
    }
    setState((s) => ({ ...s, items: [...s.items, item] }))
    setDraft((d) => ({ ...d, text: '', price: '' }))

    if (url) {
      fetchPreview(url.href)
        .then((p) =>
          patchItem(id, (it) => ({
            title: p.title || it.title,
            image: p.image,
            site: p.site || it.site,
            price: it.price || p.price || 0,
            loading: false,
          })),
        )
        .catch(() => patchItem(id, { loading: false }))
    }
  }

  const totals = useMemo(() => {
    const spent = items.filter((i) => i.bought).reduce((sum, i) => sum + i.price, 0)
    const planned = items.filter((i) => !i.bought).reduce((sum, i) => sum + i.price, 0)
    return { spent, planned, left: budget - spent, afterAll: budget - spent - planned }
  }, [items, budget])

  // Unbought gear in priority order; anything past the remaining budget is flagged.
  const ordered = useMemo(() => {
    const open = items.filter((i) => !i.bought).sort((a, b) => a.priority - b.priority)
    let running = 0
    const flagged = open.map((it) => {
      running += it.price
      return { ...it, over: it.price > 0 && running > totals.left }
    })
    return [...flagged, ...items.filter((i) => i.bought)]
  }, [items, totals.left])

  const visible = ordered.filter((it) => {
    if (filter === 'all') return true
    if (filter === 'open') return !it.bought
    if (filter === 'bought') return it.bought
    return it.category === filter
  })

  const usedCategories = CATEGORIES.filter((c) => items.some((i) => i.category === c))
  const spentPct = budget > 0 ? Math.min(100, (totals.spent / budget) * 100) : 0
  const plannedPct = budget > 0 ? Math.min(100 - spentPct, (totals.planned / budget) * 100) : 0
  const boughtCount = items.filter((i) => i.bought).length

  return (
    <main className="page">
      <header className="top">
        <div className="brand">
          <Mountain size={22} strokeWidth={2.5} aria-hidden="true" />
          <h1>Summit List</h1>
        </div>
        <p className="count">
          {boughtCount} of {items.length} packed
        </p>
      </header>

      <section className="budget" aria-label="Budget">
        <div className="budget-main">
          <span className="label">Left to spend</span>
          <strong className={totals.left < 0 ? 'big neg' : 'big'}>{money(totals.left)}</strong>
        </div>
        <div className="stats">
          <label className="stat">
            <span className="label">Budget</span>
            <span className="money-input">
              $
              <input
                type="number"
                min="0"
                inputMode="decimal"
                value={budget}
                onChange={(e) => setState((s) => ({ ...s, budget: Number(e.target.value) || 0 }))}
                aria-label="Total budget"
              />
            </span>
          </label>
          <div className="stat">
            <span className="label">Bought</span>
            <span>{money(totals.spent)}</span>
          </div>
          <div className="stat">
            <span className="label">Still on list</span>
            <span>{money(totals.planned)}</span>
          </div>
        </div>
        <div className="bar" role="img" aria-label={`${money(totals.spent)} bought, ${money(totals.planned)} still on list, of ${money(budget)}`}>
          <span className="bar-spent" style={{ width: `${spentPct}%` }} />
          <span className="bar-planned" style={{ width: `${plannedPct}%` }} />
        </div>
        {totals.afterAll < 0 && (
          <p className="warn">
            Whole list is {money(-totals.afterAll)} over budget. Items marked “over budget” are the lowest priority ones to cut or delay.
          </p>
        )}
      </section>

      <form className="add" onSubmit={addItem}>
        <input
          className="add-text"
          value={draft.text}
          onChange={(e) => setDraft({ ...draft, text: e.target.value })}
          placeholder="Paste a product link, or type a gear name"
          aria-label="Product link or gear name"
        />
        <span className="money-input add-price">
          $
          <input
            type="number"
            min="0"
            step="0.01"
            inputMode="decimal"
            value={draft.price}
            onChange={(e) => setDraft({ ...draft, price: e.target.value })}
            placeholder="Price"
            aria-label="Price"
          />
        </span>
        <select value={draft.priority} onChange={(e) => setDraft({ ...draft, priority: e.target.value })} aria-label="Priority">
          {PRIORITIES.map((p) => (
            <option key={p.value} value={p.value}>
              {p.label}
            </option>
          ))}
        </select>
        <select value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value })} aria-label="Category">
          {CATEGORIES.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <button type="submit" className="add-btn">
          <Plus size={18} aria-hidden="true" /> Add
        </button>
      </form>

      {items.length > 0 && (
        <nav className="filters" aria-label="Filter list">
          {['all', 'open', 'bought', ...usedCategories].map((f) => (
            <button key={f} className={filter === f ? 'chip on' : 'chip'} onClick={() => setFilter(f)} aria-pressed={filter === f}>
              {f === 'all' ? 'All' : f === 'open' ? 'To buy' : f === 'bought' ? 'Bought' : f}
            </button>
          ))}
        </nav>
      )}

      <ul className="list">
        {visible.map((it) => (
          <li key={it.id} className={it.bought ? 'row done' : 'row'}>
            <label className="check">
              <input type="checkbox" checked={it.bought} onChange={() => patchItem(it.id, { bought: !it.bought })} aria-label={`Bought ${it.title}`} />
              <span className="box">{it.bought && <Check size={16} strokeWidth={3} />}</span>
            </label>

            <div className="thumb">
              {it.loading ? (
                <Loader2 className="spin" size={20} aria-label="Loading preview" />
              ) : it.image ? (
                <img src={it.image} alt="" loading="lazy" onError={() => patchItem(it.id, { image: null })} />
              ) : (
                <Mountain size={22} aria-hidden="true" />
              )}
            </div>

            <div className="info">
              <input className="title" value={it.title} onChange={(e) => patchItem(it.id, { title: e.target.value })} aria-label="Item name" />
              <div className="meta">
                <select
                  className={`pill p${it.priority}`}
                  value={it.priority}
                  onChange={(e) => patchItem(it.id, { priority: Number(e.target.value) })}
                  aria-label="Priority"
                >
                  {PRIORITIES.map((p) => (
                    <option key={p.value} value={p.value}>
                      {p.label}
                    </option>
                  ))}
                </select>
                <select className="pill" value={it.category} onChange={(e) => patchItem(it.id, { category: e.target.value })} aria-label="Category">
                  {CATEGORIES.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
                {it.url && (
                  <a href={it.url} target="_blank" rel="noreferrer" className="site">
                    {it.site} <ExternalLink size={12} aria-hidden="true" />
                  </a>
                )}
                {it.over && <span className="over">Over budget</span>}
              </div>
            </div>

            <span className="money-input row-price">
              $
              <input
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                value={it.price || ''}
                placeholder="0"
                onChange={(e) => patchItem(it.id, { price: Number(e.target.value) || 0 })}
                aria-label={`Price of ${it.title}`}
              />
            </span>

            <button className="del" onClick={() => removeItem(it.id)} aria-label={`Remove ${it.title}`}>
              <Trash2 size={16} />
            </button>
          </li>
        ))}
      </ul>

      {items.length === 0 && (
        <p className="empty">Nothing here yet. Paste a link to boots, a harness, an ice axe — the picture and name fill in on their own.</p>
      )}
      {items.length > 0 && visible.length === 0 && <p className="empty">Nothing in this filter.</p>}

      <footer className="foot">Saved in this browser only.</footer>
    </main>
  )
}
