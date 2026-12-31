// Password lock. The list is stored encrypted (AES-GCM) under a key derived from the password (PBKDF2).
// After a successful unlock the key is kept in this browser so the user stays signed in until they press Lock.

const VAULT = 'summit-vault'
const SESSION = 'summit-session'
const LEGACY = 'summit-list-v1'
const ITERATIONS = 310000

const enc = new TextEncoder()
const dec = new TextDecoder()

function toB64(buf) {
  const bytes = new Uint8Array(buf)
  let out = ''
  for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(out)
}

const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))

async function deriveKey(password, salt) {
  const base = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: ITERATIONS, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, true, [
    'encrypt',
    'decrypt',
  ])
}

async function encrypt(key, salt, state) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(state)))
  return JSON.stringify({ salt: toB64(salt), iv: toB64(iv), ct: toB64(ct) })
}

async function decrypt(key, vault) {
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(vault.iv) }, key, fromB64(vault.ct))
  return JSON.parse(dec.decode(plain))
}

function readVault() {
  try {
    const v = JSON.parse(localStorage.getItem(VAULT))
    return v && v.salt && v.iv && v.ct ? v : null
  } catch {
    return null
  }
}

async function remember(key) {
  localStorage.setItem(SESSION, toB64(await crypto.subtle.exportKey('raw', key)))
}

export const hasVault = () => readVault() !== null

// First run: encrypt the current list under a new password, then drop the old unencrypted copy.
export async function createVault(password, state) {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const key = await deriveKey(password, salt)
  const sealed = await encrypt(key, salt, state)
  localStorage.setItem(VAULT, sealed)
  await decrypt(key, readVault()) // prove it reads back before deleting anything
  await remember(key)
  localStorage.removeItem(LEGACY)
  return { key, salt }
}

// Throws when the password is wrong.
export async function unlock(password) {
  const vault = readVault()
  const salt = fromB64(vault.salt)
  const key = await deriveKey(password, salt)
  const state = await decrypt(key, vault)
  await remember(key)
  return { key, salt, state }
}

// Returns the open session saved in this browser, or null if locked.
export async function resume() {
  const vault = readVault()
  const saved = localStorage.getItem(SESSION)
  if (!vault || !saved) return null
  try {
    const key = await crypto.subtle.importKey('raw', fromB64(saved), 'AES-GCM', true, ['encrypt', 'decrypt'])
    return { key, salt: fromB64(vault.salt), state: await decrypt(key, vault) }
  } catch {
    localStorage.removeItem(SESSION)
    return null
  }
}

// Saves run one after another so an older write can never land on top of a newer one.
let queue = Promise.resolve()
export function save(session, state) {
  queue = queue
    .then(() => encrypt(session.key, session.salt, state))
    .then((sealed) => localStorage.setItem(VAULT, sealed))
    .catch(() => {})
  return queue
}

export async function lock() {
  await queue
  localStorage.removeItem(SESSION)
}
