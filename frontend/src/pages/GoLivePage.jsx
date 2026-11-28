// "Go live": streamer accounts start a new stream right now. It shows up on
// Home and Discover as "Live now" until they finish it. (Scheduling a stream
// for later is out of scope.)
import { useState } from 'react'
import { Icon } from '../components/Icons.jsx'
import { StreamCard } from '../components/StreamCard.jsx'
import { CATEGORIES } from '../config.js'
import { useUser } from '../hooks/useAuth.jsx'
import { useNow } from '../hooks/useNow.js'
import { useStreams } from '../hooks/useStreams.js'
import { describe } from '../lib/schedule.js'
import { Link, navigate } from '../router.jsx'
import { createStream, defaultStreamTitle } from '../services/streams.js'

const MAX_TAGS = 3
const MAX_TAG_LENGTH = 30
const DURATION_PRESETS = [30, 45, 60, 90]

const cleanTag = (value) => value.trim().replace(/^#+/, '').replace(/\s+/g, ' ').slice(0, MAX_TAG_LENGTH)

export function GoLivePage() {
  const user = useUser()
  if (user.role !== 'streamer') {
    return (
      <div className="page">
        <p className="empty">
          Only teacher accounts can go live. <Link to="/discover" className="link">Find a live circle</Link>
        </p>
      </div>
    )
  }
  return <GoLiveForm user={user} />
}

function GoLiveForm({ user }) {
  const now = useNow(30_000)
  const streams = useStreams()
  const myLive = streams
    .filter((stream) => stream.isCreated && stream.teacherId === user.id)
    .map((stream) => describe(stream, now))
    .filter((stream) => stream.bucket === 'live')

  const [title, setTitle] = useState('')
  const [category, setCategory] = useState('')
  const [tags, setTags] = useState([])
  const [tagDraft, setTagDraft] = useState('')
  const [duration, setDuration] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const addTag = () => {
    const tag = cleanTag(tagDraft)
    setTagDraft('')
    if (!tag || tags.length >= MAX_TAGS) return
    if (tags.some((existing) => existing.toLowerCase() === tag.toLowerCase())) return
    setTags([...tags, tag])
  }
  const removeTag = (tag) => setTags(tags.filter((existing) => existing !== tag))

  const handleSubmit = async (event) => {
    event.preventDefault()
    setError('')
    const minutes = Number(duration)
    if (!category) return setError('Choose a topic for your stream.')
    if (!Number.isInteger(minutes) || minutes < 5 || minutes > 600) {
      return setError('Enter an approximate duration between 5 and 600 minutes.')
    }
    // Include a tag that was typed but not yet added.
    const pending = cleanTag(tagDraft)
    const allTags =
      pending && tags.length < MAX_TAGS && !tags.some((t) => t.toLowerCase() === pending.toLowerCase())
        ? [...tags, pending]
        : tags

    setBusy(true)
    try {
      const stream = await createStream({ title, category, tags: allTags, durationMinutes: minutes })
      navigate(`/live/${stream.slug}`)
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  return (
    <div className="page page--narrow">
      <header className="page__head">
        <p className="eyebrow">For teachers</p>
        <h1 className="page__title">Go live</h1>
        <p className="page__sub page__sub--wide">
          Set up your circle and it appears as <strong>Live now</strong> on Home and Discover. On the
          next screen, press <strong>Start stream</strong> to turn on your camera and mic.
        </p>
      </header>

      <div className="golive">
        <form className="card-panel golive__form" onSubmit={handleSubmit} noValidate>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}

          <label className="field">
            <span>Stream title</span>
            <input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              maxLength={120}
              placeholder={defaultStreamTitle(new Date(now))}
            />
            <small className="field__hint">Optional. Leave blank to use today’s date and time.</small>
          </label>

          <div className="field">
            <span id="golive-topic">
              Topic <em className="field__req">required</em>
            </span>
            <div className="chips chips--wrap" role="radiogroup" aria-labelledby="golive-topic">
              {CATEGORIES.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={category === option.value}
                  className={`chip chip--lg ${category === option.value ? 'is-active' : ''}`}
                  onClick={() => setCategory(option.value)}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>

          <label className="field">
            <span>
              Tags <em className="field__opt">up to {MAX_TAGS}, optional</em>
            </span>
            <input
              value={tagDraft}
              onChange={(event) => setTagDraft(event.target.value.replace(',', ''))}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ',') {
                  event.preventDefault()
                  addTag()
                } else if (event.key === 'Backspace' && !tagDraft && tags.length) {
                  setTags(tags.slice(0, -1))
                }
              }}
              onBlur={addTag}
              maxLength={MAX_TAG_LENGTH + 1}
              disabled={tags.length >= MAX_TAGS}
              placeholder={tags.length >= MAX_TAGS ? 'You’ve added 3 tags' : 'e.g. Beginner, then press Enter'}
            />
            {tags.length > 0 && (
              <span className="tags golive__tags">
                {tags.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    className="tag golive__tag"
                    onClick={() => removeTag(tag)}
                    aria-label={`Remove tag ${tag}`}
                  >
                    #{tag} <span aria-hidden="true">×</span>
                  </button>
                ))}
              </span>
            )}
          </label>

          <div className="field">
            <label htmlFor="golive-duration">
              Approximate duration <em className="field__req">required</em>
            </label>
            <div className="golive__duration">
              <span className="golive__minutes">
                <input
                  id="golive-duration"
                  type="number"
                  inputMode="numeric"
                  min={5}
                  max={600}
                  step={5}
                  value={duration}
                  onChange={(event) => setDuration(event.target.value)}
                  placeholder="60"
                />
                <span>min</span>
              </span>
              {DURATION_PRESETS.map((minutes) => (
                <button
                  key={minutes}
                  type="button"
                  className={`chip ${Number(duration) === minutes ? 'is-active' : ''}`}
                  onClick={() => setDuration(String(minutes))}
                >
                  {minutes} min
                </button>
              ))}
            </div>
            <small className="field__hint">
              Shown on your stream’s card. Your stream won’t end automatically; finish it whenever you’re done.
            </small>
          </div>

          <button type="submit" className="btn btn--primary btn--lg btn--block" disabled={busy}>
            <Icon name="live" className="icon icon--sm" /> {busy ? 'Going live…' : 'Go live now'}
          </button>
        </form>

        <aside className="golive__side">
          <h2 className="golive__side-title">Your live streams</h2>
          {myLive.length ? (
            <div className="stack">
              {myLive.map((stream) => (
                <StreamCard key={stream.id} stream={stream} />
              ))}
            </div>
          ) : (
            <p className="empty empty--small">
              You’re not live right now. Streams you start appear here until you finish them.
            </p>
          )}
        </aside>
      </div>
    </div>
  )
}
