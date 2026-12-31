import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Check,
  ChevronDown,
  Download,
  ExternalLink,
  LayoutGrid,
  List,
  ListChecks,
  Loader2,
  Mountain,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react'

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

const SORTS = [
  { value: 'priority', label: 'Priority' },
  { value: 'price-desc', label: 'Price: high to low' },
  { value: 'price-asc', label: 'Price: low to high' },
  { value: 'name', label: 'Name' },
  { value: 'newest', label: 'Newest' },
]

// Generic alpine starter kit: [name, category, priority]. A starting point, not a route-specific list.
const STARTER = [
  ['Mountaineering boots', 'Boots & footwear', 1],
  ['Crampons', 'Boots & footwear', 1],
  ['Gaiters', 'Boots & footwear', 2],
  ['Ice axe', 'Climbing hardware', 1],
  ['Harness', 'Climbing hardware', 1],
  ['Locking carabiners', 'Climbing hardware', 1],
  ['Belay device', 'Climbing hardware', 2],
  ['Slings & prusik cords', 'Climbing hardware', 2],
  ['Climbing helmet', 'Safety', 1],
  ['Glacier glasses', 'Safety', 1],
  ['First aid kit', 'Safety', 1],
  ['Base layers', 'Clothing & layers', 1],
  ['Insulated jacket', 'Clothing & layers', 1],
  ['Hardshell jacket', 'Clothing & layers', 1],
  ['Hardshell pants', 'Clothing & layers', 1],
  ['Gloves: liner + insulated', 'Clothing & layers', 1],
  ['Warm hat & buff', 'Clothing & layers', 2],
  ['Pack, 40–55 L', 'Packs', 1],
  ['Sleeping bag', 'Sleep & shelter', 2],
  ['Sleeping pad', 'Sleep & shelter', 2],
  ['4-season tent', 'Sleep & shelter', 3],
  ['Stove & fuel', 'Cooking & water', 2],
  ['Water bottles', 'Cooking & water', 1],
  ['Headlamp', 'Navigation & light', 1],
  ['Map, compass, GPS', 'Navigation & light', 2],
]

const money = (n) =>
  n.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })

const cost = (it) => it.price * it.qty

const DEFAULTS = {
  budget: 1500,
  trip: { name: '', date: '' },
  view: 'list',
  sort: 'priority',
  group: false,
  items: [],
}

const normalizeItem = (it) => ({ qty: 1, weight: 0, notes: '', image: null, site: null, url: null, ...it, loading: false })

function normalize(saved) {
  if (!saved || !Array.isArray(saved.items)) return null
  return {
    ...DEFAULTS,
    ...saved,
    trip: { ...DEFAULTS.trip, ...saved.trip },
    items: saved.items.filter((it) => it && it.id && typeof it.title === 'string').map(normalizeItem),
  }
}

function load() {
  try {
    return normalize(JSON.parse(localStorage.getItem(STORAGE_KEY))) || DEFAULTS
  } catch {
    return DEFAULTS
  }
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

function daysUntil(date) {
  if (!date) return null
  const target = new Date(`${date}T00:00:00`)
  if (Number.isNaN(target.getTime())) return null
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  return Math.round((target - today) / 86400000)
}

export default function App() {
  const [state, setState] = useState(load)
  const [draft, setDraft] = useState({ text: '', price: '', priority: 1, category: CATEGORIES[0] })
  const [status, setStatus] = useState('all')
  const [category, setCategory] = useState(null)
  const [query, setQuery] = useState('')
  const [openId, setOpenId] = useState(null)
  const [notice, setNotice] = useState('')
  const fileRef = useRef(null)
  const { budget, trip, items, view, sort, group } = state

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  }, [state])

  const set = (patch) => setState((s) => ({ ...s, ...patch }))

  const patchItem = (id, patch) =>
    setState((s) => ({
      ...s,
      items: s.items.map((it) => (it.id === id ? { ...it, ...(typeof patch === 'function' ? patch(it) : patch) } : it)),
    }))

  const removeItem = (id) => setState((s) => ({ ...s, items: s.items.filter((it) => it.id !== id) }))

  function refetch(id, href, keepTitle) {
    patchItem(id, { loading: true })
    fetchPreview(href)
      .then((p) =>
        patchItem(id, (it) => ({
          title: keepTitle ? it.title : p.title || it.title,
          image: p.image || it.image,
          site: p.site || it.site,
          price: it.price || p.price || 0,
          loading: false,
        })),
      )
      .catch(() => patchItem(id, { loading: false }))
  }

  function addItem(e) {
    e.preventDefault()
    const text = draft.text.trim()
    if (!text) return
    const url = toUrl(text)
    const host = url ? url.hostname.replace(/^www\./, '') : null
    const item = normalizeItem({
      id: crypto.randomUUID(),
      url: url ? url.href : null,
      title: host || text,
      site: host,
      price: Number(draft.price) || 0,
      priority: Number(draft.priority),
      category: draft.category,
      bought: false,
    })
    setState((s) => ({ ...s, items: [...s.items, { ...item, loading: Boolean(url) }] }))
    setDraft((d) => ({ ...d, text: '', price: '' }))
    if (url) refetch(item.id, url.href, false)
  }

  function addStarter() {
    const have = new Set(items.map((i) => i.title.toLowerCase()))
    const fresh = STARTER.filter(([title]) => !have.has(title.toLowerCase())).map(([title, cat, priority]) =>
      normalizeItem({ id: crypto.randomUUID(), title, category: cat, priority, price: 0, bought: false }),
    )
    setState((s) => ({ ...s, items: [...s.items, ...fresh] }))
    setNotice(fresh.length ? `Added ${fresh.length} starter items. Set prices and paste links as you shop.` : 'Starter items are already on the list.')
  }

  function exportData() {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = 'summit-list.json'
    a.click()
    URL.revokeObjectURL(a.href)
  }

  function importData(e) {
    const file = e.target.files[0]
    e.target.value = ''
    if (!file) return
    file
      .text()
      .then((text) => {
        const next = normalize(JSON.parse(text))
        if (!next) throw new Error('bad file')
        setState(next)
        setNotice(`Imported ${next.items.length} items.`)
      })
      .catch(() => setNotice('That file is not a Summit List backup.'))
  }

  const totals = useMemo(() => {
    const open = items.filter((i) => !i.bought)
    const spent = items.filter((i) => i.bought).reduce((sum, i) => sum + cost(i), 0)
    const planned = open.reduce((sum, i) => sum + cost(i), 0)
    const must = open.filter((i) => i.priority === 1).reduce((sum, i) => sum + cost(i), 0)
    const weight = items.reduce((sum, i) => sum + i.weight * i.qty, 0)
    return { spent, planned, must, weight, left: budget - spent, afterAll: budget - spent - planned }
  }, [items, budget])

  // Walk unbought gear in priority order; whatever no longer fits in the remaining budget is "over".
  const overIds = useMemo(() => {
    const ids = new Set()
    let running = 0
    items
      .filter((i) => !i.bought)
      .sort((a, b) => a.priority - b.priority)
      .forEach((it) => {
        running += cost(it)
        if (cost(it) > 0 && running > totals.left) ids.add(it.id)
      })
    return ids
  }, [items, totals.left])

  const byCategory = useMemo(
    () =>
      CATEGORIES.map((name) => {
        const list = items.filter((i) => i.category === name)
        return {
          name,
          count: list.length,
          bought: list.filter((i) => i.bought).reduce((s, i) => s + cost(i), 0),
          planned: list.filter((i) => !i.bought).reduce((s, i) => s + cost(i), 0),
        }
      }).filter((c) => c.count > 0),
    [items],
  )
  const maxCategory = Math.max(1, ...byCategory.map((c) => c.bought + c.planned))

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    const order = new Map(items.map((it, i) => [it.id, i]))
    const sorters = {
      priority: (a, b) => a.priority - b.priority || order.get(a.id) - order.get(b.id),
      'price-desc': (a, b) => cost(b) - cost(a),
      'price-asc': (a, b) => cost(a) - cost(b),
      name: (a, b) => a.title.localeCompare(b.title),
      newest: (a, b) => order.get(b.id) - order.get(a.id),
    }
    return items
      .filter((it) => {
        if (status === 'open' && it.bought) return false
        if (status === 'bought' && !it.bought) return false
        if (category && it.category !== category) return false
        if (q && !`${it.title} ${it.site || ''} ${it.notes}`.toLowerCase().includes(q)) return false
        return true
      })
      .sort((a, b) => Number(a.bought) - Number(b.bought) || sorters[sort](a, b))
  }, [items, status, category, query, sort])

  const groups = group
    ? CATEGORIES.map((name) => ({ name, list: visible.filter((i) => i.category === name) })).filter((g) => g.list.length)
    : [{ name: null, list: visible }]

  const spentPct = budget > 0 ? Math.min(100, (totals.spent / budget) * 100) : 0
  const plannedPct = budget > 0 ? Math.min(100 - spentPct, (totals.planned / budget) * 100) : 0
  const boughtCount = items.filter((i) => i.bought).length
  const days = daysUntil(trip.date)
  const perWeek = days > 0 && totals.planned > 0 ? totals.planned / Math.max(1, Math.ceil(days / 7)) : null

  return (
    <div className="shell">
      <aside className="side">
        <div className="brand">
          <Mountain size={22} strokeWidth={2.5} aria-hidden="true" />
          <h1>Summit List</h1>
        </div>

        <section className="panel">
          <h2>Trip</h2>
          <input
            className="trip-name"
            value={trip.name}
            onChange={(e) => set({ trip: { ...trip, name: e.target.value } })}
            placeholder="Name your climb"
            aria-label="Trip name"
          />
          <div className="trip-row">
            <input type="date" value={trip.date} onChange={(e) => set({ trip: { ...trip, date: e.target.value } })} aria-label="Trip date" />
            {days !== null && <span className="days">{days > 0 ? `${days} days to go` : days === 0 ? 'Today' : 'Date passed'}</span>}
          </div>
        </section>

        <section className="panel">
          <h2>Budget</h2>
          <strong className={totals.left < 0 ? 'big neg' : 'big'}>{money(totals.left)}</strong>
          <span className="sub">left of</span>
          <span className="money-input">
            $
            <input
              type="number"
              min="0"
              inputMode="decimal"
              value={budget}
              onChange={(e) => set({ budget: Number(e.target.value) || 0 })}
              aria-label="Total budget"
            />
          </span>
          <div className="bar" role="img" aria-label={`${money(totals.spent)} bought, ${money(totals.planned)} still to buy, of ${money(budget)}`}>
            <span className="bar-spent" style={{ width: `${spentPct}%` }} />
            <span className="bar-planned" style={{ width: `${plannedPct}%` }} />
          </div>
          <dl className="facts">
            <div>
              <dt><i className="dot spent" />Bought</dt>
              <dd>{money(totals.spent)}</dd>
            </div>
            <div>
              <dt><i className="dot planned" />Still to buy</dt>
              <dd>{money(totals.planned)}</dd>
            </div>
            <div>
              <dt>Must-haves left</dt>
              <dd>{money(totals.must)}</dd>
            </div>
            {perWeek && (
              <div>
                <dt>Set aside per week</dt>
                <dd>{money(perWeek)}</dd>
              </div>
            )}
          </dl>
          {totals.afterAll < 0 && (
            <p className="warn">
              Full list is {money(-totals.afterAll)} over. Items tagged “Over budget” are the first to cut or delay.
            </p>
          )}
        </section>

        {byCategory.length > 0 && (
          <section className="panel">
            <h2>By category</h2>
            <ul className="cats">
              {byCategory.map((c) => (
                <li key={c.name}>
                  <button
                    className={category === c.name ? 'cat on' : 'cat'}
                    onClick={() => setCategory(category === c.name ? null : c.name)}
                    aria-pressed={category === c.name}
                  >
                    <span className="cat-top">
                      <span>{c.name}</span>
                      <span className="num">{money(c.bought + c.planned)}</span>
                    </span>
                    <span className="cat-bar">
                      <span className="bar-spent" style={{ width: `${(c.bought / maxCategory) * 100}%` }} />
                      <span className="bar-planned" style={{ width: `${(c.planned / maxCategory) * 100}%` }} />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="panel">
          <h2>Pack</h2>
          <dl className="facts">
            <div>
              <dt>Checked off</dt>
              <dd>
                {boughtCount} of {items.length}
              </dd>
            </div>
            <div>
              <dt>Total weight</dt>
              <dd>
                {(totals.weight / 1000).toFixed(1)} kg · {(totals.weight / 453.592).toFixed(1)} lb
              </dd>
            </div>
          </dl>
        </section>

        <section className="panel tools">
          <button onClick={addStarter}>
            <ListChecks size={16} aria-hidden="true" /> Add starter checklist
          </button>
          <button onClick={exportData}>
            <Download size={16} aria-hidden="true" /> Export backup
          </button>
          <button onClick={() => fileRef.current.click()}>
            <Upload size={16} aria-hidden="true" /> Import backup
          </button>
          <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={importData} />
          <p className="fine">Saved in this browser only. Export to move it to another device.</p>
        </section>
      </aside>

      <main className="main">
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

        {notice && (
          <p className="notice" role="status">
            {notice}
            <button onClick={() => setNotice('')}>Dismiss</button>
          </p>
        )}

        <div className="toolbar">
          <h2>
            {category || 'All gear'} <span className="muted">{visible.length}</span>
          </h2>
          <label className="search">
            <Search size={16} aria-hidden="true" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search" aria-label="Search gear" />
          </label>
          <div className="seg" role="group" aria-label="Status">
            {[
              ['all', 'All'],
              ['open', 'To buy'],
              ['bought', 'Bought'],
            ].map(([v, label]) => (
              <button key={v} className={status === v ? 'on' : ''} onClick={() => setStatus(v)} aria-pressed={status === v}>
                {label}
              </button>
            ))}
          </div>
          <select value={sort} onChange={(e) => set({ sort: e.target.value })} aria-label="Sort by">
            {SORTS.map((s) => (
              <option key={s.value} value={s.value}>
                Sort: {s.label}
              </option>
            ))}
          </select>
          <label className="toggle">
            <input type="checkbox" checked={group} onChange={(e) => set({ group: e.target.checked })} /> Group
          </label>
          <div className="seg" role="group" aria-label="Layout">
            <button className={view === 'list' ? 'on' : ''} onClick={() => set({ view: 'list' })} aria-pressed={view === 'list'} aria-label="List view">
              <List size={16} />
            </button>
            <button className={view === 'grid' ? 'on' : ''} onClick={() => set({ view: 'grid' })} aria-pressed={view === 'grid'} aria-label="Grid view">
              <LayoutGrid size={16} />
            </button>
          </div>
        </div>

        {groups.map((g) => (
          <section key={g.name || 'all'}>
            {g.name && (
              <h3 className="group-head">
                {g.name}
                <span className="muted">
                  {g.list.length} · {money(g.list.reduce((s, i) => s + cost(i), 0))}
                </span>
              </h3>
            )}
            <ul className={view === 'grid' ? 'items grid' : 'items'}>
              {g.list.map((it) => (
                <Item
                  key={it.id}
                  it={it}
                  over={overIds.has(it.id)}
                  open={openId === it.id}
                  onToggle={() => setOpenId(openId === it.id ? null : it.id)}
                  patch={(p) => patchItem(it.id, p)}
                  remove={() => removeItem(it.id)}
                  refetch={() => refetch(it.id, it.url, true)}
                />
              ))}
            </ul>
          </section>
        ))}

        {items.length === 0 && (
          <div className="empty">
            <p>No gear yet. Paste a link above and the picture and name fill in on their own.</p>
            <button className="add-btn" onClick={addStarter}>
              <ListChecks size={18} aria-hidden="true" /> Start from a mountaineering checklist
            </button>
          </div>
        )}
        {items.length > 0 && visible.length === 0 && <p className="empty">Nothing matches these filters.</p>}
      </main>
    </div>
  )
}

function Item({ it, over, open, onToggle, patch, remove, refetch }) {
  return (
    <li className={`item${it.bought ? ' done' : ''}${open ? ' open' : ''}`}>
      <label className="check">
        <input type="checkbox" checked={it.bought} onChange={() => patch({ bought: !it.bought })} aria-label={`Bought ${it.title}`} />
        <span className="box">{it.bought && <Check size={16} strokeWidth={3} />}</span>
      </label>

      <div className="thumb">
        {it.loading ? (
          <Loader2 className="spin" size={20} aria-label="Loading preview" />
        ) : it.image ? (
          <img src={it.image} alt="" loading="lazy" onError={() => patch({ image: null })} />
        ) : (
          <Mountain size={22} aria-hidden="true" />
        )}
      </div>

      <div className="info">
        <input className="title" value={it.title} onChange={(e) => patch({ title: e.target.value })} aria-label="Item name" />
        <div className="meta">
          <select className={`pill p${it.priority}`} value={it.priority} onChange={(e) => patch({ priority: Number(e.target.value) })} aria-label="Priority">
            {PRIORITIES.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
          <select className="pill" value={it.category} onChange={(e) => patch({ category: e.target.value })} aria-label="Category">
            {CATEGORIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
          {it.url && (
            <a href={it.url} target="_blank" rel="noreferrer" className="site">
              {it.site} <ExternalLink size={12} aria-hidden="true" />
            </a>
          )}
          {it.qty > 1 && <span className="tag">×{it.qty}</span>}
          {over && <span className="over">Over budget</span>}
        </div>
      </div>

      <span className="money-input price">
        $
        <input
          type="number"
          min="0"
          step="0.01"
          inputMode="decimal"
          value={it.price || ''}
          placeholder="0"
          onChange={(e) => patch({ price: Number(e.target.value) || 0 })}
          aria-label={`Price of ${it.title}`}
        />
      </span>

      <div className="actions">
        <button className="icon" onClick={onToggle} aria-expanded={open} aria-label={`Details for ${it.title}`}>
          <ChevronDown size={18} className={open ? 'flip' : ''} />
        </button>
        <button className="icon danger" onClick={remove} aria-label={`Remove ${it.title}`}>
          <Trash2 size={16} />
        </button>
      </div>

      {open && (
        <div className="details">
          <label className="wide">
            <span>Link</span>
            <span className="with-btn">
              <input
                value={it.url || ''}
                placeholder="https://"
                onChange={(e) => {
                  const u = toUrl(e.target.value)
                  patch({ url: e.target.value || null, site: u ? u.hostname.replace(/^www\./, '') : it.site })
                }}
              />
              <button onClick={refetch} disabled={!toUrl(it.url || '') || it.loading}>
                <RefreshCw size={14} aria-hidden="true" /> Get picture
              </button>
            </span>
          </label>
          <label>
            <span>Quantity</span>
            <input type="number" min="1" value={it.qty} onChange={(e) => patch({ qty: Math.max(1, Math.round(Number(e.target.value)) || 1) })} />
          </label>
          <label>
            <span>Weight each (g)</span>
            <input type="number" min="0" value={it.weight || ''} placeholder="0" onChange={(e) => patch({ weight: Number(e.target.value) || 0 })} />
          </label>
          <label className="wide">
            <span>Picture URL</span>
            <input value={it.image || ''} placeholder="Paste an image address if none was found" onChange={(e) => patch({ image: e.target.value || null })} />
          </label>
          <label className="wide">
            <span>Notes</span>
            <textarea rows="2" value={it.notes} placeholder="Size, color, where it's cheapest, rent vs buy…" onChange={(e) => patch({ notes: e.target.value })} />
          </label>
        </div>
      )}
    </li>
  )
}
