// Live video, through LiveKit (WebRTC).
//
// Flask hands out a LiveKit token for a circle (POST /api/live/<slug>/token).
// Streamer accounts get a token that can publish camera, mic and screen share;
// everyone else gets a watch-only token, so LiveKit itself blocks viewers from
// broadcasting. The video never passes through Flask.
//
//   getLiveToken(slug) -> { token, url, canPublish }

import { api } from './api.js'

export function getLiveToken(slug) {
  return api('POST', `/live/${encodeURIComponent(slug)}/token`)
}
