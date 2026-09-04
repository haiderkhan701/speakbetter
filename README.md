# SpeakBetter MVP

SpeakBetter is a browser-based English speaking practice experience with live speech-to-text, immediate grammar feedback, an AI coach interface, progress tracking, and downloadable session reports.

## Run locally

First, configure your environment variables. Create a `.env.local` file in the root directory and add your Gemini API key:
```
GEMINI_API_KEY=your_gemini_api_key_here
# Optional: override the model (default is gemini-3.5-flash)
GEMINI_MODEL=gemini-3.5-flash
# Optional: enables server-side transcription for mobile browsers
GOOGLE_APPLICATION_CREDENTIALS="google-credentials.json"
```

Then, install dependencies and start the development server:

```powershell
npm install
npm run dev
```

Then open `http://localhost:4173` in Chrome or Edge. Live speech recognition requires a secure context (`https://` or `localhost`) and microphone permission.

## What works in this MVP

- Responsive landing page, dark mode, guest/auth entry points
- Create/join room flows with invite-code copying
- Browser-native live speech recognition in Chrome/Edge
- Server-side Google Speech transcription fallback for mobile browsers
- Per-device speaker identification
- Gemini-powered grammar correction, Hindi/Hinglish translation, and explanations
- Live transcript, feedback panel, AI coach suggestions
- Practice prompts, participant states, timer, session report
- Transcript TXT export, corrections CSV export, PDF via browser print

## Production integration points

For true multi-device rooms, connect the room UI to a Socket.io signaling server and exchange WebRTC offers, answers, and ICE candidates. Each authenticated socket/device should map to one speaker identity.

For production transcription and feedback, stream each participant's separate WebRTC audio track to Deepgram or OpenAI Realtime, then send finalized utterances to an AI model for structured grammar feedback. Persist users, rooms, transcripts, and reports in PostgreSQL; use NextAuth for Google/email sign-in.

Recommended deployment split:

- Frontend: Next.js on Vercel
- Signaling/API: Express + Socket.io on Railway or Render
- Database: managed PostgreSQL
- Transcription: Deepgram or OpenAI Realtime API
- Grammar/coach: Gemini API with structured JSON outputs

## Hindi and Hinglish support

Inside a room, use the Speech mode dropdown:

- `English / Hinglish` for Indian English and Hindi-English sentences spoken in Latin-style Hinglish.
- `Hindi to Hinglish + English` when speaking mostly Hindi. Browser speech recognition may produce Hindi text, and SpeakBetter asks Gemini to convert it to a Hinglish transcript plus natural English.
