// The live video block on a circle's page (LiveKit over WebRTC).
//
// Everyone who opens the page joins the circle's LiveKit room and watches
// whoever is broadcasting. Streamer accounts also get Start / End stream and a
// screen-share toggle. Viewers' tokens can't publish (see services/live.js),
// so hiding the buttons isn't the only thing stopping them.
//
// Leaving the page disconnects, which also ends a streamer's broadcast.
import { useEffect, useReducer, useRef, useState } from 'react'
import { Room, RoomEvent, Track } from 'livekit-client'
import { getLiveToken } from '../services/live.js'
import { Icon } from './Icons.jsx'

// Any of these changing can change what we show, so we just re-render.
const REFRESH_EVENTS = [
  RoomEvent.ConnectionStateChanged,
  RoomEvent.ParticipantConnected,
  RoomEvent.ParticipantDisconnected,
  RoomEvent.TrackSubscribed,
  RoomEvent.TrackUnsubscribed,
  RoomEvent.TrackMuted,
  RoomEvent.TrackUnmuted,
  RoomEvent.TrackPublished,
  RoomEvent.TrackUnpublished,
  RoomEvent.LocalTrackPublished,
  RoomEvent.LocalTrackUnpublished,
  RoomEvent.AudioPlaybackStatusChanged,
]

/** The participant currently sharing video: ourselves first, then anyone else. */
function findBroadcaster(room) {
  const isSharing = (participant) =>
    [Track.Source.Camera, Track.Source.ScreenShare].some(
      (source) => participant.getTrackPublication(source)?.track,
    )
  if (isSharing(room.localParticipant)) return room.localParticipant
  return [...room.remoteParticipants.values()].find(isSharing) ?? null
}

function trackOf(participant, source) {
  const publication = participant?.getTrackPublication(source)
  return publication?.track && !publication.isMuted ? publication.track : null
}

export function LivePlayer({ slug, canStream, badge }) {
  const [room, setRoom] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [endedBy, setEndedBy] = useState(null)
  const lastBroadcasterName = useRef(null)
  const [, refresh] = useReducer((n) => n + 1, 0)

  // Join the circle's room for as long as the page is open.
  useEffect(() => {
    const next = new Room({ adaptiveStream: true, dynacast: true })
    let cancelled = false
    REFRESH_EVENTS.forEach((event) => next.on(event, refresh))
    next.on(RoomEvent.Disconnected, () => {
      if (!cancelled) setError('You were disconnected from the live room. Refresh to rejoin.')
    })

    getLiveToken(slug)
      .then(({ token, url }) => {
        if (cancelled) return
        setRoom(next)
        return next.connect(url, token)
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || 'Could not join the live room.')
      })

    return () => {
      cancelled = true
      next.removeAllListeners()
      next.disconnect()
    }
  }, [slug])

  const connected = room?.state === 'connected'
  const broadcaster = connected ? findBroadcaster(room) : null
  const isMine = Boolean(broadcaster && room && broadcaster === room.localParticipant)
  const someoneElseLive = Boolean(broadcaster && !isMine)
  const broadcasterName = broadcaster ? broadcaster.name || 'The teacher' : null

  // Remember who was live, so once they stop we can say "<name> has ended the stream."
  useEffect(() => {
    if (broadcasterName) {
      lastBroadcasterName.current = broadcasterName
      setEndedBy(null)
    } else if (connected && lastBroadcasterName.current) {
      setEndedBy(lastBroadcasterName.current)
      lastBroadcasterName.current = null
    }
  }, [broadcasterName, connected])

  const screen = trackOf(broadcaster, Track.Source.ScreenShare)
  const camera = trackOf(broadcaster, Track.Source.Camera)
  const mainVideo = screen ?? camera
  const cornerVideo = screen ? camera : null
  const audioTracks = isMine
    ? []
    : [Track.Source.Microphone, Track.Source.ScreenShareAudio]
        .map((source) => trackOf(broadcaster, source))
        .filter(Boolean)
  const sharingScreen = isMine && Boolean(room.localParticipant.getTrackPublication(Track.Source.ScreenShare)?.track)

  const run = async (action) => {
    setBusy(true)
    setError('')
    try {
      await action(room.localParticipant)
    } catch (err) {
      setError(
        err?.name === 'NotAllowedError'
          ? 'Your browser blocked the camera, microphone or screen. Allow access and try again.'
          : err?.message || 'Something went wrong with the stream.',
      )
    } finally {
      setBusy(false)
      refresh()
    }
  }

  const startStream = () =>
    run(async (me) => {
      await me.setCameraEnabled(true)
      await me.setMicrophoneEnabled(true)
    })

  // Unpublish (and stop) every local track. setCameraEnabled(false) /
  // setMicrophoneEnabled(false) only *mute*: the tracks stay published, so
  // viewers (and we) would still see an "audio only" broadcaster.
  const endStream = () =>
    run(async (me) => {
      const tracks = [...me.trackPublications.values()]
        .map((publication) => publication.track)
        .filter(Boolean)
      await Promise.all(tracks.map((track) => me.unpublishTrack(track, true)))
    })

  const toggleScreen = () =>
    run((me) => me.setScreenShareEnabled(!sharingScreen, { audio: true }))

  const viewers = connected ? room.remoteParticipants.size + 1 : null

  let message = 'Connecting to the live room…'
  if (error && !connected) message = error
  else if (connected && !broadcaster && endedBy) message = `${endedBy} has ended the stream.`
  else if (connected && !broadcaster)
    message = canStream ? 'You’re not live yet. Press Start stream when you’re ready.' : 'Waiting for the teacher to go live…'
  else if (broadcaster && !mainVideo) message = `${broadcaster.name || 'The teacher'} is live (audio only)`

  return (
    <>
      <div className="room__video" aria-label="Live video area">
        {mainVideo ? (
          <TrackVideo track={mainVideo} className="room__media" mirror={isMine && !screen} />
        ) : (
          <>
            <span className="room__video-dots" />
            <div className="room__video-center">
              <span className="room__play">
                <Icon name="play" filled className="icon icon--lg" />
              </span>
              <p>{message}</p>
            </div>
          </>
        )}
        {cornerVideo && <TrackVideo track={cornerVideo} className="room__media-corner" mirror={isMine} />}
        {audioTracks.map((track) => (
          <TrackAudio key={track.sid} track={track} />
        ))}

        <div className="room__video-top">
          <span className={`badge ${broadcaster ? 'badge--live' : 'badge--ghost'}`}>
            {broadcaster ? '● Live' : badge}
          </span>
          {viewers !== null && (
            <span className="badge badge--ghost">
              <Icon name="users" className="icon icon--xs" /> {viewers} present
            </span>
          )}
        </div>

        {connected && room.canPlaybackAudio === false && audioTracks.length > 0 && (
          <button type="button" className="btn btn--gold room__unmute" onClick={() => room.startAudio()}>
            Tap to turn on sound
          </button>
        )}
      </div>

      {canStream && (
        <div className="room__controls">
          {isMine ? (
            <>
              <button type="button" className="btn btn--outline" onClick={toggleScreen} disabled={busy}>
                {sharingScreen ? 'Stop sharing screen' : 'Share screen'}
              </button>
              <button type="button" className="btn btn--live" onClick={endStream} disabled={busy}>
                {busy ? 'Ending…' : 'End stream'}
              </button>
            </>
          ) : (
            <button
              type="button"
              className="btn btn--gold"
              onClick={startStream}
              disabled={!connected || busy || someoneElseLive}
            >
              {busy ? 'Starting…' : 'Start stream'}
            </button>
          )}
          <span className="room__controls-note">
            {someoneElseLive
              ? `${broadcaster.name || 'Another teacher'} is already live in this circle.`
              : isMine
                ? 'You’re live. Leaving this page ends the stream.'
                : ''}
          </span>
        </div>
      )}
      {error && connected && <p className="room__error">{error}</p>}
    </>
  )
}

function TrackVideo({ track, className, mirror }) {
  const ref = useRef(null)
  useEffect(() => {
    const element = ref.current
    track.attach(element)
    return () => {
      track.detach(element)
    }
  }, [track])
  return (
    <video
      ref={ref}
      className={`${className}${mirror ? ' is-mirrored' : ''}`}
      autoPlay
      playsInline
      muted
    />
  )
}

function TrackAudio({ track }) {
  const ref = useRef(null)
  useEffect(() => {
    const element = ref.current
    track.attach(element)
    return () => {
      track.detach(element)
    }
  }, [track])
  return <audio ref={ref} autoPlay />
}
