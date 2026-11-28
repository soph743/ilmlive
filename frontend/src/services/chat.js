// Live chat for a circle, sent over the circle's LiveKit room as data messages.
//
//                public                          private
//   streamer     sends to everyone,              sends to one chosen participant
//                receives everything              who is in the room right now
//   viewer       sends to everyone,              sends to the person broadcasting;
//                sees all public messages         sees only the streamer's private
//                                                 replies addressed to them
//
// Private messages are addressed with LiveKit's destinationIdentities, so the
// LiveKit server only delivers them to the recipient: other viewers never
// receive them at all. On top of that, viewers ignore "private" messages that
// don't come from a streamer (roles are set by Flask in the token).
//
// Messages are not stored anywhere: you see what was sent while you were in the
// room (plus a few demo starter messages).
//
//   sendChat(room, { text, to })                  -> the message, for showing locally
//   readChat(payload, participant, localIsStreamer) -> a message to show, or null
//   starterMessages(streamId)                     -> demo messages

import { isStreamer } from '../hooks/useLiveRoom.js'

export const CHAT_TOPIC = 'chat'
export const MAX_LENGTH = 1000

const encoder = new TextEncoder()
const decoder = new TextDecoder()
const NOW = Date.now()

const newId = () => `m-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`

/**
 * Sends a chat message. `to` is a participant for a private message, or
 * null for a public one. Returns the message as the sender should see it.
 */
export async function sendChat(room, { text, to }) {
  const body = typeof text === 'string' ? text.trim().slice(0, MAX_LENGTH) : ''
  if (!body) throw new Error('Write a message first.')
  if (!room || room.state !== 'connected') throw new Error('You’re not connected to the live room yet.')
  if (to && !room.remoteParticipants.has(to.identity)) {
    throw new Error(`${to.name || 'That person'} has left the stream.`)
  }

  const message = { id: newId(), text: body, private: Boolean(to) }
  await room.localParticipant.publishData(encoder.encode(JSON.stringify(message)), {
    reliable: true,
    topic: CHAT_TOPIC,
    ...(to ? { destinationIdentities: [to.identity] } : {}),
  })

  const me = room.localParticipant
  return {
    ...message,
    authorId: me.identity,
    authorName: me.name || 'You',
    mine: true,
    toId: to?.identity ?? null,
    toName: to ? to.name || 'Guest' : null,
    createdAt: Date.now(),
  }
}

/** Turns a received data packet into a message to show, or null to ignore it. */
export function readChat(payload, participant, localIsStreamer) {
  if (!participant) return null // only accept chat from people in the room
  let data
  try {
    data = JSON.parse(decoder.decode(payload))
  } catch {
    return null
  }
  const text = typeof data?.text === 'string' ? data.text.trim().slice(0, MAX_LENGTH) : ''
  if (!text) return null

  const isPrivate = data.private === true
  // Viewers only take private messages from streamers, never from other viewers.
  if (isPrivate && !localIsStreamer && !isStreamer(participant)) return null

  return {
    id: `${participant.identity}:${typeof data.id === 'string' ? data.id.slice(0, 40) : newId()}`,
    text,
    private: isPrivate,
    authorId: participant.identity, // set by LiveKit, can't be faked by the sender
    authorName: participant.name || 'Guest',
    mine: false,
    toId: null,
    toName: null,
    createdAt: Date.now(),
  }
}

// A few starter messages so a live chat isn't empty in the demo.
const STARTERS = [
  {
    id: 'seed-1',
    streamId: 'surah-al-kahf-lessons',
    authorName: 'Maryam',
    text: 'Assalamu alaykum everyone, so glad to join today.',
    createdAt: NOW - 14 * 60_000,
  },
  {
    id: 'seed-2',
    streamId: 'surah-al-kahf-lessons',
    authorName: 'Omar',
    text: 'Could we revisit the story of Musa and Khidr after this part?',
    createdAt: NOW - 9 * 60_000,
  },
  {
    id: 'seed-3',
    streamId: 'arabic-alphabet-vowels',
    authorName: 'Fatima',
    text: 'The way the letters connect finally makes sense, thank you!',
    createdAt: NOW - 6 * 60_000,
  },
]

export function starterMessages(streamId) {
  return STARTERS.filter((message) => message.streamId === streamId).map((message) => ({
    ...message,
    authorId: 'seed',
    private: false,
    mine: false,
    toId: null,
    toName: null,
  }))
}
