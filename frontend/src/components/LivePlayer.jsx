// The live video block on a circle's page (LiveKit over WebRTC).
//
// Everyone who opens the page joins the circle's LiveKit room and watches
// whoever is broadcasting. Streamer accounts also get Start / End stream, plus
// mic / camera / screen-share toggles along the bottom of the video box. Viewers' tokens can't publish (see services/live.js),
// so hiding the buttons isn't the only thing stopping them.
//
// The room connection itself lives in hooks/useLiveRoom.js (shared with the
// chat); leaving the page disconnects, which also ends a streamer's broadcast.
import { useEffect, useRef, useState } from 'react'
import { Track } from 'livekit-client'
import { findBroadcaster } from '../hooks/useLiveRoom.js'
import { Icon } from './Icons.jsx'

function isMuted(participant, source) {
  const publication = participant?.getTrackPublication(source)
  return Boolean(publication?.track && publication.isMuted)
}

function trackOf(participant, source) {
  const publication = participant?.getTrackPublication(source)
  return publication?.track && !publication.isMuted ? publication.track : null
}

export function LivePlayer({ live, canStream, badge }) {
  const { room, connected, refresh } = live
  const [actionError, setActionError] = useState('')
  // Which action is in flight ('start', 'end', 'mic', ...), so only that button shows progress.
  const [pending, setPending] = useState(null)
  const busy = pending !== null
  const [endedBy, setEndedBy] = useState(null)
  // What the streamer wants shared when they press Start stream.
  const [wantMic, setWantMic] = useState(true)
  const [wantCamera, setWantCamera] = useState(true)
  const lastBroadcasterName = useRef(null)
  const error = actionError || live.error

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
  // While live, the real track state is the source of truth; before that, the
  // streamer's choice for when they start.
  const micOn = isMine ? Boolean(trackOf(room.localParticipant, Track.Source.Microphone)) : wantMic
  const cameraOn = isMine ? Boolean(trackOf(room.localParticipant, Track.Source.Camera)) : wantCamera
  const broadcasterMicMuted = Boolean(broadcaster) && !isMine &&
    (isMuted(broadcaster, Track.Source.Microphone) || !broadcaster.getTrackPublication(Track.Source.Microphone))

  const run = async (name, action) => {
    setPending(name)
    setActionError('')
    try {
      await action(room.localParticipant)
    } catch (err) {
      setActionError(
        err?.name === 'NotAllowedError'
          ? 'Your browser blocked the camera, microphone or screen. Allow access and try again.'
          : err?.message || 'Something went wrong with the stream.',
      )
    } finally {
      setPending(null)
      refresh()
    }
  }

  // Both tracks are always published (so we count as the broadcaster and can
  // flip them later); the ones the streamer switched off are muted right away.
  // Muting the camera also releases the device, so its light goes off.
  const startStream = () =>
    run('start', async (me) => {
      await me.setCameraEnabled(true)
      await me.setMicrophoneEnabled(true)
      if (!wantCamera) await me.setCameraEnabled(false)
      if (!wantMic) await me.setMicrophoneEnabled(false)
    })

  const toggleMic = () => {
    if (!isMine) return setWantMic((on) => !on)
    setWantMic(!micOn)
    run('mic', (me) => me.setMicrophoneEnabled(!micOn))
  }

  const toggleCamera = () => {
    if (!isMine) return setWantCamera((on) => !on)
    setWantCamera(!cameraOn)
    run('camera', (me) => me.setCameraEnabled(!cameraOn))
  }

  // Unpublish (and stop) every local track. setCameraEnabled(false) /
  // setMicrophoneEnabled(false) only *mute*: the tracks stay published, so
  // viewers (and we) would still see an "audio only" broadcaster.
  const endStream = () =>
    run('end', async (me) => {
      const tracks = [...me.trackPublications.values()]
        .map((publication) => publication.track)
        .filter(Boolean)
      await Promise.all(tracks.map((track) => me.unpublishTrack(track, true)))
    })

  const toggleScreen = () =>
    run('screen', (me) => me.setScreenShareEnabled(!sharingScreen, { audio: true }))

  const viewers = connected ? room.remoteParticipants.size + 1 : null

  let message = 'Connecting to the live room…'
  if (error && !connected) message = error
  else if (connected && !broadcaster && endedBy) message = `${endedBy} has ended the stream.`
  else if (connected && !broadcaster)
    message = canStream ? 'You’re not live yet. Pick your mic and camera below, then press Start stream.' : 'Waiting for the teacher to go live…'
  else if (isMine && !mainVideo) message = micOn ? 'Your camera is off. Viewers can only hear you.' : 'Your camera and mic are off.'
  else if (broadcaster && !mainVideo)
    message = broadcasterMicMuted
      ? `${broadcaster.name || 'The teacher'} is live (camera and mic off)`
      : `${broadcaster.name || 'The teacher'} is live (camera off)`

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
          <span className="room__video-badges">
            {broadcasterMicMuted && (
              <span className="badge badge--ghost">
                <Icon name="mic-off" className="icon icon--xs" /> Muted
              </span>
            )}
            {viewers !== null && (
              <span className="badge badge--ghost">
                <Icon name="users" className="icon icon--xs" /> {viewers} present
              </span>
            )}
          </span>
        </div>

        {canStream && connected && !someoneElseLive && (
          <div className="room__media-bar" role="toolbar" aria-label="Your microphone and camera">
            <MediaToggle
              on={micOn}
              onClick={toggleMic}
              disabled={busy}
              icon="mic"
              label={micOn ? 'Mute microphone' : 'Unmute microphone'}
            />
            <MediaToggle
              on={cameraOn}
              onClick={toggleCamera}
              disabled={busy}
              icon="camera"
              label={cameraOn ? 'Turn camera off' : 'Turn camera on'}
            />
            {isMine && (
              <MediaToggle
                on
                active={sharingScreen}
                onClick={toggleScreen}
                disabled={busy}
                icon="screen"
                label={sharingScreen ? 'Stop sharing screen' : 'Share screen'}
              />
            )}
          </div>
        )}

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
              <button type="button" className="btn btn--live" onClick={endStream} disabled={busy}>
                {pending === 'end' ? 'Ending…' : 'End stream'}
              </button>
            </>
          ) : (
            <button
              type="button"
              className="btn btn--gold"
              onClick={startStream}
              disabled={!connected || busy || someoneElseLive}
            >
              {pending === 'start' ? 'Starting…' : 'Start stream'}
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

function MediaToggle({ on, active = false, onClick, disabled, icon, label }) {
  return (
    <button
      type="button"
      className={`room__media-btn${on ? '' : ' is-off'}${active ? ' is-active' : ''}`}
      onClick={onClick}
      disabled={disabled}
      aria-pressed={icon === 'screen' ? active : on}
      aria-label={label}
      title={label}
    >
      <Icon name={on || icon === 'screen' ? icon : `${icon}-off`} className="icon" />
    </button>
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
