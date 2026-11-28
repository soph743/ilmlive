// DEMO learning notes, stored in this browser's localStorage.
// Swap these for your backend (Firestore, Flask API, ...) later; keep the names.
//
//   getNote(userId, streamId)                -> string
//   saveNote(userId, streamId, body)
//
// Live chat is in services/chat.js (it goes over the LiveKit room).

import { read, write } from '../lib/storage.js'

const NOTES_KEY = 'notes'

const noteKey = (userId, streamId) => `${userId}:${streamId}`

export function getNote(userId, streamId) {
  return read(NOTES_KEY, {})[noteKey(userId, streamId)]?.body ?? ''
}

export function saveNote(userId, streamId, body) {
  const text = typeof body === 'string' ? body.trim().slice(0, 12000) : ''
  if (!text) throw new Error('Write a note before saving.')
  write(NOTES_KEY, {
    ...read(NOTES_KEY, {}),
    [noteKey(userId, streamId)]: { body: text, updatedAt: Date.now() },
  })
}