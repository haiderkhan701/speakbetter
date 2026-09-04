# Publish SpeakBetter

The app includes its own dependency-free Node room server. A public deployment gives the Invite button a real HTTPS link and enables cross-device audio signaling and synchronized transcripts.

## Render

1. Put the `speakbetter` folder in a GitHub repository.
2. In Render, create a new Blueprint and select that repository.
3. Render detects `render.yaml`. Deploy the service.
4. The Render build command must be `npm ci && npm run build`; this installs Next.js before running `next build`.
5. The Render start command must be `npm start`.
6. In **Environment**, add `GEMINI_API_KEY` so AI grammar correction works in production.
7. For mobile/server transcription, add `GOOGLE_CREDENTIALS_JSON` with the full Google Cloud service-account JSON as one line.
8. Optional: add `GEMINI_MODEL` to override the default model.
9. Open the generated HTTPS URL and create a room.
10. Use **Invite** to copy a room-specific link for friends.

## Railway

1. Deploy the `speakbetter` folder as a Node service.
2. Use `npm start` as the start command.
3. Generate a public domain in Railway.

The server reads the platform-provided `PORT` automatically. AI grammar correction requires `GEMINI_API_KEY`; server-side phone transcription requires `GOOGLE_CREDENTIALS_JSON`. The voice room and transcript UI still load without those keys.
