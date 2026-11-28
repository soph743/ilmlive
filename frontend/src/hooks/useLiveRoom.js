// Joins a circle's LiveKit room for as long as the component is mounted.
//
// One connection is shared by the video player and the live chat. The hook
// re-renders its caller whenever something that changes what we show happens
// (people joining/leaving, tracks starting/stopping, ...).
import { useEffect, useReducer, useState } from 'react'
import { Room, RoomEvent, Track } from 'livekit-client'
import { getLiveToken } from '../services/live.js'

const REFRESH_EVENTS = [
  RoomEvent.ConnectionStateChanged,
  RoomEvent.ParticipantConnected,
  RoomEvent.ParticipantDisconnected,
  RoomEvent.ParticipantAttributesChanged,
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

/** @returns {{ room: Room | null, connected: boolean, error: string, refresh: () => void }} */
export function useLiveRoom(slug) {
  const [room, setRoom] = useState(null)
  const [error, setError] = useState('')
  const [, refresh] = useReducer((n) => n + 1, 0)

  useEffect(() => {
    const next = new Room({ adaptiveStream: true, dynacast: true })
    let cancelled = false
    setError('')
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
      setRoom(null)
      next.removeAllListeners()
      next.disconnect()
    }
  }, [slug])

  return { room, connected: room?.state === 'connected', error, refresh }
}

/** The participant currently sharing video: ourselves first, then anyone else. */
export function findBroadcaster(room) {
  const isSharing = (participant) =>
    [Track.Source.Camera, Track.Source.ScreenShare].some(
      (source) => participant.getTrackPublication(source)?.track,
    )
  if (isSharing(room.localParticipant)) return room.localParticipant
  return [...room.remoteParticipants.values()].find(isSharing) ?? null
}

/** Role comes from the token Flask issued (see backend/app/routes/live.py). */
export function isStreamer(participant) {
  return participant?.attributes?.role === 'streamer'
}
