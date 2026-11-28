import { useEffect, useRef, useState } from 'react'
import { RoomEvent } from 'livekit-client'
import { FollowButton } from '../components/FollowButton.jsx'
import { LivePlayer } from '../components/LivePlayer.jsx'
import { Icon } from '../components/Icons.jsx'
import { useUser } from '../hooks/useAuth.jsx'
import { useNow } from '../hooks/useNow.js'
import { initialsOf } from '../lib/format.js'
import { describe } from '../lib/schedule.js'
import { findBroadcaster, useLiveRoom } from '../hooks/useLiveRoom.js'
import { CHAT_TOPIC, readChat, sendChat, starterMessages } from '../services/chat.js'
import { getNote, saveNote } from '../services/liveRoom.js'
import { getStreamBySlug } from '../services/streams.js'
import { Link } from '../router.jsx'

const MAX_MESSAGES = 300
const byName = (a, b) => (a.name || '').localeCompare(b.name || '')

export function LivePage({ slug }) {
  const stream = getStreamBySlug(slug)
  if (!stream) {
    return (
      <div className="page">
        <p className="empty">
          We couldn’t find that circle. <Link to="/discover" className="link">Browse live circles</Link>
        </p>
      </div>
    )
  }
  return <LiveRoom key={stream.slug} stream={stream} />
}

function LiveRoom({ stream: rawStream }) {
  const user = useUser()
  const now = useNow(15_000)
  const stream = describe(rawStream, now)
  const isLive = stream.bucket === 'live'
  const amStreamer = user.role === 'streamer'
  const live = useLiveRoom(stream.slug)
  const { room, connected } = live

  const [tab, setTab] = useState('chat')
  const [channel, setChannel] = useState('public')
  const [draft, setDraft] = useState('')
  const [chatFeedback, setChatFeedback] = useState('')
  const [messages, setMessages] = useState(() => starterMessages(stream.id))
  const [recipientId, setRecipientId] = useState('')
  const [sending, setSending] = useState(false)

  const [savedNote, setSavedNote] = useState(() => getNote(user.id, stream.id))
  const [note, setNote] = useState(savedNote)
  const [noteFeedback, setNoteFeedback] = useState('')

  const scroller = useRef(null)

  const addMessage = (message) => setMessages((list) => [...list, message].slice(-MAX_MESSAGES))

  // Chat arrives over the LiveKit room (see services/chat.js).
  useEffect(() => {
    if (!room) return
    const onData = (payload, participant, _kind, topic) => {
      if (topic !== CHAT_TOPIC) return
      const message = readChat(payload, participant, amStreamer)
      if (message) addMessage(message)
    }
    room.on(RoomEvent.DataReceived, onData)
    return () => {
      room.off(RoomEvent.DataReceived, onData)
    }
  }, [room, amStreamer])

  // Who a private message goes to. Streamers pick anyone in the room right now;
  // viewers always message whoever is broadcasting.
  const others = connected ? [...room.remoteParticipants.values()].sort(byName) : []
  const broadcaster = connected ? findBroadcaster(room) : null
  const privateTo = amStreamer
    ? (others.find((participant) => participant.identity === recipientId) ?? null)
    : broadcaster && broadcaster !== room.localParticipant
      ? broadcaster
      : null
  const privateToName = privateTo ? privateTo.name || 'Guest' : ''
  const isPrivate = channel === 'private'
  const canSend = Boolean(draft.trim()) && connected && !sending && (!isPrivate || privateTo)

  const replyPrivately = (identity) => {
    setChannel('private')
    setRecipientId(identity)
    setChatFeedback('')
  }

  // Keep the newest message in view.
  useEffect(() => {
    if (scroller.current) scroller.current.scrollTop = scroller.current.scrollHeight
  }, [messages, tab])

  const handleSend = async () => {
    if (!canSend) return
    setSending(true)
    try {
      const message = await sendChat(room, { text: draft, to: isPrivate ? privateTo : null })
      addMessage(message)
      setDraft('')
      setChatFeedback(
        !message.private
          ? 'Message sent.'
          : amStreamer
            ? `Sent privately to ${message.toName}.`
            : `Your private question was sent to ${message.toName}.`,
      )
    } catch (err) {
      setChatFeedback(err.message || 'Your message couldn’t be sent.')
    } finally {
      setSending(false)
    }
  }

  const handleSave = () => {
    try {
      saveNote(user.id, stream.id, note)
      setSavedNote(note.trim())
      setNoteFeedback('Saved to your account.')
    } catch (err) {
      setNoteFeedback(err.message)
    }
  }

  const unsaved = note.trim() !== savedNote

  return (
    <div className="room">
      <section className="room__stage">
        <div className="room__video-wrap">
          <LivePlayer
            live={live}
            canStream={amStreamer}
            badge={isLive ? 'Scheduled now' : stream.whenLabel}
          />
        </div>

        <div className="room__info">
          <div className="tags tags--dark">
            <span className="tag tag--gold">{stream.categoryLabel}</span>
            {stream.tags.map((tag) => (
              <span key={tag} className="tag">
                #{tag}
              </span>
            ))}
          </div>
          <h1 className="room__title">{stream.title}</h1>
          <div className="room__host">
            <span className="avatar avatar--gold">{initialsOf(stream.hostName)}</span>
            <strong>{stream.hostName}</strong>
            <FollowButton teacherId={stream.teacherId} tone="dark" />
          </div>
          <p className="room__summary">{stream.summary}</p>
        </div>
      </section>

      <aside className="room__side">
        <div className="tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'chat'}
            className={tab === 'chat' ? 'is-active' : ''}
            onClick={() => setTab('chat')}
          >
            <Icon name="chat" className="icon icon--sm" /> Live chat
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'notes'}
            className={tab === 'notes' ? 'is-active' : ''}
            onClick={() => setTab('notes')}
          >
            <Icon name="notes" className="icon icon--sm" /> My notes
          </button>
        </div>

        {tab === 'chat' ? (
          <>
            <div className="chat__list" ref={scroller}>
              {messages.length ? (
                messages.map((message) => (
                  <div key={message.id} className={`msg ${message.private ? 'msg--private' : ''}`}>
                    <div className="msg__head">
                      <strong>{message.mine ? 'You' : message.authorName}</strong>
                      <span>
                        {message.private && <Icon name="lock" className="icon icon--xs" />}
                        {!message.private
                          ? 'Public'
                          : message.mine
                            ? `Private to ${message.toName}`
                            : amStreamer
                              ? 'Private question'
                              : 'Private reply'}
                      </span>
                    </div>
                    <p>{message.text}</p>
                    {amStreamer && !message.mine && connected && room.remoteParticipants.has(message.authorId) && (
                      <button
                        type="button"
                        className="msg__reply"
                        onClick={() => replyPrivately(message.authorId)}
                      >
                        <Icon name="lock" className="icon icon--xs" /> Reply privately
                      </button>
                    )}
                  </div>
                ))
              ) : (
                <div className="chat__empty">
                  <span className="chat__empty-icon">
                    <Icon name="chat" />
                  </span>
                  <strong>The conversation starts here</strong>
                  <small>Welcome others with a thoughtful message.</small>
                </div>
              )}
            </div>

            <div className="chat__compose">
              <div className="segmented segmented--small">
                <button
                  type="button"
                  className={channel === 'public' ? 'is-active' : ''}
                  onClick={() => setChannel('public')}
                >
                  Public chat
                </button>
                <button
                  type="button"
                  className={isPrivate ? 'is-active is-private' : ''}
                  onClick={() => setChannel('private')}
                >
                  <Icon name="lock" className="icon icon--xs" /> {amStreamer ? 'Message privately' : 'Ask privately'}
                </button>
              </div>
              {isPrivate && amStreamer && (
                <label className="chat__recipient">
                  <span>To</span>
                  <select
                    value={privateTo ? privateTo.identity : ''}
                    onChange={(event) => setRecipientId(event.target.value)}
                    disabled={!others.length}
                  >
                    <option value="" disabled>
                      {others.length ? 'Choose someone in the stream…' : 'No one else is in the stream'}
                    </option>
                    {others.map((participant) => (
                      <option key={participant.identity} value={participant.identity}>
                        {participant.name || 'Guest'}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {isPrivate && (
                <p className="chat__private-note">
                  {privateTo
                    ? amStreamer
                      ? `Only you and ${privateToName} will see this message.`
                      : `Only you and ${privateToName} can see this question.`
                    : amStreamer
                      ? 'Choose who to message. Only people in the stream right now are listed.'
                      : 'You can ask privately once the teacher is live.'}
                </p>
              )}
              <div className="chat__row">
                <textarea
                  value={draft}
                  onChange={(event) => setDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && !event.shiftKey) {
                      event.preventDefault()
                      handleSend()
                    }
                  }}
                  rows={2}
                  maxLength={1000}
                  aria-label="Chat message"
                  placeholder={
                    !isPrivate
                      ? 'Join the conversation…'
                      : amStreamer
                        ? privateTo
                          ? `Message ${privateToName} privately…`
                          : 'Message someone privately…'
                        : 'Ask the teacher privately…'
                  }
                />
                <button
                  type="button"
                  className="send"
                  onClick={handleSend}
                  disabled={!canSend}
                  aria-label="Send message"
                >
                  <Icon name="send" className="icon icon--sm" />
                </button>
              </div>
              {chatFeedback && <p className="feedback">{chatFeedback}</p>}
            </div>
          </>
        ) : (
          <div className="notes">
            <div className="notes__banner">
              <strong>Private learning notes</strong>
              These are saved to your account for this circle and are never shared in chat.
            </div>
            <textarea
              value={note}
              onChange={(event) => {
                setNote(event.target.value)
                setNoteFeedback('')
              }}
              aria-label="My notes"
              placeholder="Capture an ayah, reflection, question, or action point…"
            />
            <button type="button" className="btn btn--primary btn--block" onClick={handleSave} disabled={!note.trim() || !unsaved}>
              <Icon name="bookmark" className="icon icon--sm" /> Save my notes
            </button>
            <p className="feedback">
              {noteFeedback || (unsaved && note.trim() ? 'You have unsaved changes.' : savedNote ? 'All changes saved.' : '')}
            </p>
          </div>
        )}
      </aside>
    </div>
  )
}