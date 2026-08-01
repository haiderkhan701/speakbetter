'use client';

import { useState, useEffect, useRef } from 'react';
import LandingView from '../components/LandingView';
import RoomView from '../components/RoomView';
import Dialogs from '../components/Dialogs';
import { useWebRTC } from '../lib/useWebRTC';
import { useSpeech } from '../lib/useSpeech';

const grammarRules = [
  { pattern: /\bi am agree\b/gi, replacement: "I agree", explanation: "“Agree” is already a verb, so it doesn’t need “am.”", type: "Verb form" },
  { pattern: /\bi am go(?:ing)? to (?:the )?market yesterday\b/gi, replacement: "I went to the market yesterday", explanation: "The sentence refers to the past, so use “went” instead of “am go.”", type: "Past tense" },
  { pattern: /\bsince (\d+) years?\b/gi, replacement: "for $1 years", explanation: "Use “for” with a length of time and “since” with a starting point.", type: "Preposition" },
  { pattern: /\bhe go\b/gi, replacement: "he goes", explanation: "With “he,” use the third-person form “goes.”", type: "Subject–verb agreement" },
  { pattern: /\bshe have\b/gi, replacement: "she has", explanation: "With “she,” use “has” instead of “have.”", type: "Subject–verb agreement" },
  { pattern: /\bdid not went\b/gi, replacement: "did not go", explanation: "After “did,” use the base form of the verb.", type: "Past tense" },
  { pattern: /\bmore better\b/gi, replacement: "better", explanation: "“Better” is already comparative, so it doesn’t need “more.”", type: "Comparative" },
  { pattern: /\bdiscuss about\b/gi, replacement: "discuss", explanation: "“Discuss” takes an object directly, without “about.”", type: "Preposition" },
  { pattern: /\bvery happy\b/gi, replacement: "delighted", explanation: "“Delighted” is a more expressive and natural alternative to “very happy.”", type: "Vocabulary" }
];

export default function Home() {
  const [inRoom, setInRoom] = useState(false);
  const [roomCode, setRoomCode] = useState("BLOOM42");
  const [userName, setUserName] = useState("You");
  
  const [messages, setMessages] = useState([
    { speaker: "Amara", initials: "AM", color: "blue", time: "10:21", text: "I think a place can change you when it gives you a completely new perspective." },
    { speaker: "Ravi", initials: "RA", color: "violet", time: "10:22", text: "For me, it was my first visit to the mountains. I had never seen anything so quiet." },
    { speaker: "Julia", initials: "JL", color: "yellow", time: "10:23", text: "That makes sense. Sometimes silence helps us notice what we have been missing." },
    { speaker: "You", initials: "YO", color: "coral", time: "10:24", text: "I am agree with that. My hometown made me feel more confident.", you: true },
    { speaker: "SpeakBetter correction", initials: "OK", color: "mint", time: "10:24", text: "I agree with that. My hometown made me feel more confident.", corrected: true }
  ]);
  
  const [corrections, setCorrections] = useState([
    { original: "I am agree with that. My hometown made me feel more confident.", corrected: "I agree with that. My hometown made me feel more confident.", explanation: "“Agree” is already a verb, so it doesn’t need “am.”", type: "Verb form", time: "10:24" }
  ]);

  const [activeDialog, setActiveDialog] = useState(null);
  const [toastMessage, setToastMessage] = useState(null);
  const toastTimeoutRef = useRef(null);
  const [theme, setTheme] = useState("light");

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const urlParams = new URLSearchParams(window.location.search);
      const room = urlParams.get("room");
      if (room) {
        setRoomCode(room);
        setActiveDialog('joinDialog');
      }
      const savedTheme = localStorage.getItem("speakbetter-theme");
      if (savedTheme) {
        setTheme(savedTheme);
        if (savedTheme === 'dark') document.body.classList.add('dark');
      }
    }
  }, []);

  const toast = (msg) => {
    setToastMessage(msg);
    if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
    toastTimeoutRef.current = setTimeout(() => setToastMessage(null), 2400);
  };

  const toggleTheme = () => {
    const newTheme = theme === 'dark' ? 'light' : 'dark';
    setTheme(newTheme);
    document.body.classList.toggle('dark');
    localStorage.setItem("speakbetter-theme", newTheme);
  };

  const webrtc = useWebRTC(inRoom, roomCode, userName, setMessages, setCorrections, toast);
  const speech = useSpeech(inRoom, userName, webrtc, setMessages, setCorrections, toast, grammarRules);

  const enterRoom = (name, code) => {
    setUserName(name || "You");
    setRoomCode(code || "BLOOM42");
    setInRoom(true);
    setActiveDialog(null);
    toast(`You joined Morning conversation`);
  };

  useEffect(() => {
    if (inRoom) {
      setTimeout(() => speech.startSpeechRecognition(), 100);
    }
  }, [inRoom]);

  const leaveRoom = () => {
    speech.stopSpeechRecognition();
    webrtc.leave();
    setInRoom(false);
    setActiveDialog('reportDialog');
  };

  return (
    <>
      <div id="toast" className={`toast ${toastMessage ? 'show' : ''}`} role="status" aria-live="polite">
        {toastMessage}
      </div>
      <div id="remoteAudio" aria-hidden="true" ref={webrtc.audioContainerRef}></div>

      {!inRoom && (
        <LandingView 
          onJoin={() => setActiveDialog('joinDialog')}
          onCreate={() => setActiveDialog('createDialog')}
          onSignIn={() => setActiveDialog('authDialog')}
          toggleTheme={toggleTheme}
        />
      )}

      {inRoom && (
        <RoomView
          userName={userName}
          roomCode={roomCode}
          messages={messages}
          corrections={corrections}
          onLeave={leaveRoom}
          onHome={() => { speech.stopSpeechRecognition(); webrtc.leave(); setInRoom(false); }}
          onInvite={async () => {
            const link = `${window.location.origin}${window.location.pathname}?room=${encodeURIComponent(roomCode)}`;
            try { await navigator.clipboard.writeText(link); toast("Invite link copied"); } catch (_) { toast(link); }
          }}
          micOn={speech.micOn}
          toggleMic={() => speech.micOn ? speech.stopSpeechRecognition() : speech.startSpeechRecognition()}
          interimText={speech.interimText}
          openDashboard={() => setActiveDialog('dashboardDialog')}
        />
      )}

      <Dialogs
        activeDialog={activeDialog}
        setActiveDialog={setActiveDialog}
        roomCode={roomCode}
        setRoomCode={setRoomCode}
        userName={userName}
        setUserName={setUserName}
        onEnterRoom={enterRoom}
        messages={messages}
        corrections={corrections}
      />
    </>
  );
}
