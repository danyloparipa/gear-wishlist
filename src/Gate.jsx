import { useEffect, useState } from 'react'
import { Loader2, LockKeyhole, Mountain } from 'lucide-react'
import App, { load, normalize } from './App.jsx'
import { createVault, hasVault, lock, resume, save, unlock } from './vault.js'

const MIN_LENGTH = 6

export default function Gate() {
  const [stage, setStage] = useState('loading') // loading | setup | locked | open
  const [session, setSession] = useState(null)
  const [initial, setInitial] = useState(null)
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!hasVault()) return setStage('setup')
    resume().then((s) => {
      if (!s) return setStage('locked')
      open(s, s.state)
    })
    // Ask the browser not to evict this site's storage.
    navigator.storage?.persist?.().catch(() => {})
  }, [])

  function open(s, state) {
    setSession({ key: s.key, salt: s.salt })
    setInitial(normalize(state) || load())
    setPassword('')
    setConfirm('')
    setError('')
    setStage('open')
  }

  async function submit(e) {
    e.preventDefault()
    setError('')
    if (stage === 'setup') {
      if (password.length < MIN_LENGTH) return setError(`Use at least ${MIN_LENGTH} characters.`)
      if (password !== confirm) return setError('The two passwords do not match.')
    }
    setBusy(true)
    try {
      if (stage === 'setup') {
        const state = load()
        open(await createVault(password, state), state)
      } else {
        const s = await unlock(password)
        open(s, s.state)
      }
    } catch {
      setError(stage === 'setup' ? 'Could not set the password in this browser.' : 'Wrong password.')
    } finally {
      setBusy(false)
    }
  }

  if (stage === 'open') {
    return (
      <App
        initial={initial}
        onSave={(state) => save(session, state)}
        onLock={() => lock().then(() => setStage('locked'))}
      />
    )
  }

  return (
    <div className="shell">
      <aside className="side gate">
        <div className="brand">
          <Mountain size={22} strokeWidth={2.5} aria-hidden="true" />
          <h1>Summit List</h1>
        </div>

        {stage === 'loading' ? (
          <Loader2 className="spin" size={20} aria-label="Loading" />
        ) : (
          <form className="panel gate-form" onSubmit={submit}>
            <h2>{stage === 'setup' ? 'Set a password' : 'Locked'}</h2>
            <p className="fine">
              {stage === 'setup'
                ? 'This password locks your gear list on this device. There is no reset, so pick one you will remember.'
                : 'Enter your password to open your gear list.'}
            </p>
            <label>
              <span>Password</span>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={stage === 'setup' ? 'new-password' : 'current-password'}
                autoFocus
              />
            </label>
            {stage === 'setup' && (
              <label>
                <span>Repeat password</span>
                <input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" />
              </label>
            )}
            {error && (
              <p className="warn" role="alert">
                {error}
              </p>
            )}
            <button type="submit" className="add-btn" disabled={busy || !password}>
              <LockKeyhole size={16} aria-hidden="true" />
              {busy ? 'Working…' : stage === 'setup' ? 'Set password' : 'Unlock'}
            </button>
            <p className="fine">You stay signed in on this device until you press Lock.</p>
          </form>
        )}
      </aside>
      <main className="main" />
    </div>
  )
}
