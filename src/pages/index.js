import React, { useState, useEffect, useRef } from 'react';
import Head from 'next/head';
import { WebRTCRoom } from '../lib/webrtc';
import { analyzeSentence } from '../lib/speech';

const Modal = ({ isOpen, onClose, className, children, id }) => {
  const ref = useRef();
  
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    
    if (isOpen && !dialog.open) {
      dialog.showModal();
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    
    const handleClose = () => {
       if (onClose) onClose();
    };
    
    dialog.addEventListener('close', handleClose);
    return () => dialog.removeEventListener('close', handleClose);
  }, [onClose]);

  return (
    <dialog ref={ref} className={className} id={id}>
      {children}
    </dialog>
  );
};

export default function Home() {
  const [inRoom, setInRoom] = useState(false);
  const [roomCode, setRoomCode] = useState('');
  const [userName, setUserName] = useState('You');
  const [micOn, setMicOn] = useState(false);
  const [speakerOn, setSpeakerOn] = useState(true);
  const [listening, setListening] = useState(false);
  const [peerStatuses, setPeerStatuses] = useState({});
  
  const wakeLockRef = useRef(null);

  useEffect(() => {
    if (inRoom && typeof navigator !== 'undefined' && 'wakeLock' in navigator) {
      const requestWakeLock = async () => {
        try {
          wakeLockRef.current = await navigator.wakeLock.request('screen');
        } catch (err) {
          console.warn('Wake lock failed:', err);
        }
      };
      requestWakeLock();
      const handleVisibility = () => {
        if (document.visibilityState === 'visible' && inRoom) {
          requestWakeLock();
        }
      };
      document.addEventListener('visibilitychange', handleVisibility);
      return () => {
        if (wakeLockRef.current) {
          wakeLockRef.current.release().catch(() => {});
          wakeLockRef.current = null;
        }
        document.removeEventListener('visibilitychange', handleVisibility);
      };
    }
  }, [inRoom]);
  const [messages, setMessages] = useState([]);
  const [corrections, setCorrections] = useState([]);
  const [peers, setPeers] = useState([]);
  const [roomTab, setRoomTab] = useState('transcript');
  const [streamingCorrection, setStreamingCorrection] = useState(null);
  const [activeDialog, setActiveDialog] = useState(null);
  const [interimText, setInterimText] = useState('');
  const [roomTimer, setRoomTimer] = useState("00:00");
  const [showCoach, setShowCoach] = useState(true);
  const [showParticipants, setShowParticipants] = useState(false);
  const [speechLanguage, setSpeechLanguage] = useState('en-IN');
  const startTimeRef = useRef(null);
  const timerIntervalRef = useRef(null);
  const [toastMessage, setToastMessage] = useState('');
  const toastTimeoutRef = useRef(null);

  const audioRoomRef = useRef(null);
  const recognitionRef = useRef(null);
  const speechSocketRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const speechRestartBlockedRef = useRef(false);
  const transcriptPaneRef = useRef(null);
  const prevPeersLengthRef = useRef(0);

  useEffect(() => {
    if (peers.length > prevPeersLengthRef.current) {
      try {
        const ctx = new (window.AudioContext || window.webkitAudioContext)();
        const osc = ctx.createOscillator();
        const gainNode = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(880, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(1760, ctx.currentTime + 0.1);
        gainNode.gain.setValueAtTime(0.1, ctx.currentTime);
        gainNode.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.1);
        osc.connect(gainNode);
        gainNode.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.1);
        setTimeout(() => {
          if (ctx.state !== 'closed') ctx.close();
        }, 200);
      } catch (e) {
        console.error('Audio play failed:', e);
      }
    }
    prevPeersLengthRef.current = peers.length;
  }, [peers.length]);

  useEffect(() => {
    setRoomCode(Math.random().toString(36).substring(2, 8).toUpperCase());
    
    // Check if room param exists in URL
    const urlParams = new URLSearchParams(window.location.search);
    const roomParam = urlParams.get('room');
    if (roomParam) {
      setRoomCode(roomParam.toUpperCase());
      setTimeout(() => setActiveDialog('join'), 150);
    }
  }, []);

  const toast = (msg) => {
    setToastMessage(msg);
    if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
    toastTimeoutRef.current = setTimeout(() => setToastMessage(''), 2400);
  };

  const updateTimer = () => {
    if (!startTimeRef.current) return;
    const seconds = Math.floor((Date.now() - startTimeRef.current) / 1000);
    const formatted = `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
    setRoomTimer(formatted);
  };

  const now = () => new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  const startServerTranscription = (languageOverride = null) => {
    const stream = audioRoomRef.current?.stream;
    if (!stream || typeof WebSocket === 'undefined' || typeof MediaRecorder === 'undefined') return false;

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const socket = new WebSocket(`${protocol}//${window.location.host}/api/speech`);
    const lang = languageOverride || speechLanguage;
    let recorder = null;

    socket.onopen = () => {
      socket.send(JSON.stringify({ type: 'start', lang, sampleRate: 48000 }));
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : 'audio/webm';
      recorder = new MediaRecorder(stream, { mimeType });
      mediaRecorderRef.current = recorder;
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0 && socket.readyState === WebSocket.OPEN) {
          socket.send(event.data);
        }
      };
      recorder.start(1000);
      setListening(true);
    };

    socket.onmessage = (event) => {
      const data = JSON.parse(event.data);
      if (data.error) {
        console.warn('Server transcription error:', data.error);
        stopServerTranscription();
        toast('Live transcription is temporarily unavailable on this device.');
        return;
      }
      if (data.text && data.isFinal) {
        addSentence(data.text);
        setInterimText('');
      } else if (data.text) {
        setInterimText(data.text);
      }
    };

    socket.onerror = () => {
      stopServerTranscription();
      toast('Live transcription connection failed.');
    };

    socket.onclose = () => {
      if (speechSocketRef.current === socket) {
        speechSocketRef.current = null;
        setListening(false);
        setInterimText('');
      }
    };

    speechSocketRef.current = socket;
    return true;
  };

  const stopServerTranscription = () => {
    if (mediaRecorderRef.current) {
      try {
        if (mediaRecorderRef.current.state !== 'inactive') mediaRecorderRef.current.stop();
      } catch (_) {}
      mediaRecorderRef.current = null;
    }
    if (speechSocketRef.current) {
      try {
        if (speechSocketRef.current.readyState === WebSocket.OPEN) {
          speechSocketRef.current.send(JSON.stringify({ type: 'stop' }));
        }
        speechSocketRef.current.close();
      } catch (_) {}
      speechSocketRef.current = null;
    }
  };

  const startSpeechRecognition = (isRestart = false, languageOverride = null) => {
    if (!isRestart) speechRestartBlockedRef.current = false;

    if (startServerTranscription(languageOverride)) {
      setMicOn(true);
      micOnRef.current = true;
      if (audioRoomRef.current) audioRoomRef.current.setMuted(false);
      return;
    }

    if (speechRestartBlockedRef.current) return;

    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      toast('Speech recognition is not supported in this browser. Please use Chrome.');
      return;
    }

    // Stop any existing recognition session
    if (recognitionRef.current) {
      try { recognitionRef.current.stop(); } catch (_) {}
    }

    const recognition = new SpeechRecognition();
    const lang = languageOverride || speechLanguage;

    // Map app language codes to Web Speech API language codes
    const langMap = {
      'en-IN': 'en-IN',
      'hi-IN': 'hi-IN',
    };
    recognition.lang = langMap[lang] || 'en-IN';
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      console.log('Web Speech API started, lang:', recognition.lang);
      setListening(true);
    };

    recognition.onresult = (event) => {
      let interimTranscript = '';
      let finalTranscript = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const transcript = event.results[i][0].transcript;
        if (event.results[i].isFinal) {
          finalTranscript += transcript;
        } else {
          interimTranscript += transcript;
        }
      }
      if (finalTranscript) {
        addSentence(finalTranscript);
        setInterimText('');
      } else if (interimTranscript) {
        setInterimText(interimTranscript);
      }
    };

    recognition.onerror = (event) => {
      console.error('Speech recognition error:', event.error);
      if (event.error === 'not-allowed') {
        toast('Microphone permission denied. Please allow microphone access in your browser settings.');
        setMicOn(false);
        micOnRef.current = false;
        speechRestartBlockedRef.current = true;
      } else if (event.error === 'network') {
        speechRestartBlockedRef.current = true;
        toast('Live transcription is temporarily unavailable on this device.');
      } else if (event.error !== 'aborted' && event.error !== 'no-speech') {
        speechRestartBlockedRef.current = true;
        toast('Live transcription paused. Your mic audio is still shared.');
        console.warn('Speech recognition error (non-fatal):', event.error);
      }
    };

    recognition.onend = () => {
      console.log('Speech recognition ended');
      setListening(false);
      setInterimText('');
      // Auto-restart if mic is still supposed to be on
      if (micOnRef.current && inRoomRef.current && !speechRestartBlockedRef.current) {
        setTimeout(() => {
          startSpeechRecognition(true);
        }, 300);
      }
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch (e) {
      console.error('Failed to start recognition:', e);
    }

    setMicOn(true);
    micOnRef.current = true;
    if (audioRoomRef.current) {
      audioRoomRef.current.setMuted(false);
    }
  };

  const stopSpeechRecognition = () => {
    setMicOn(false);
    micOnRef.current = false;
    setListening(false);
    setInterimText('');
    speechRestartBlockedRef.current = true;
    stopServerTranscription();
    if (recognitionRef.current) {
      try { recognitionRef.current.stop(); } catch (_) {}
      recognitionRef.current = null;
    }
    if (audioRoomRef.current) audioRoomRef.current.setMuted(true);
  };

  // Broadcast mic/speaker status to all peers via data channels
  const broadcastStatus = (mic, speaker) => {
    if (audioRoomRef.current) {
      audioRoomRef.current.send({
        type: 'status-update',
        micOn: mic,
        speakerOn: speaker,
      });
    }
  };

  // Toggle speaker (mute/unmute incoming audio)
  const toggleSpeaker = () => {
    const next = !speakerOn;
    setSpeakerOn(next);
    // Mute/unmute all remote audio elements
    const container = document.getElementById('remoteAudio');
    if (container) {
      container.querySelectorAll('audio').forEach(audio => {
        audio.muted = !next;
      });
    }
    broadcastStatus(micOn, next);
  };

  const micOnRef = useRef(micOn);
  const inRoomRef = useRef(inRoom);
  useEffect(() => { micOnRef.current = micOn; }, [micOn]);
  useEffect(() => { inRoomRef.current = inRoom; }, [inRoom]);

  const toggleMic = () => {
    if (micOn) {
      stopSpeechRecognition();
      broadcastStatus(false, speakerOn);
    } else {
      startSpeechRecognition();
      broadcastStatus(true, speakerOn);
    }
  };

  const addSentence = async (text) => {
    if (!text.trim()) return;
    const msg = {
      speaker: userName || 'You',
      initials: (userName || 'You').slice(0, 2).toUpperCase(),
      color: "coral",
      time: now(),
      text: text.trim(),
      you: true,
    };
    setMessages(prev => [...prev, msg]);
    if (audioRoomRef.current) {
      audioRoomRef.current.send({ type: "chat", message: { ...msg, you: false } });
    }

    setStreamingCorrection({ original: text.trim(), text: "Analyzing..." });
    const correction = await analyzeSentence(text, (chunk) => {
      setStreamingCorrection({ 
         original: text.trim(), 
         text: chunk || "Analyzing..." 
      });
    }, { speechLanguage });
    setStreamingCorrection(null);

    if (correction?.error) {
      toast(correction.message);
      return;
    }

    if (correction) {
      setCorrections(prev => [...prev, correction]);
      setMessages(prev => [...prev, {
        speaker: "Corrected English",
        initials: "OK",
        color: "mint",
        time: correction.time,
        text: correction.corrected,
        corrected: true,
      }]);
      toast("Your coach found a small improvement");
      if (audioRoomRef.current) {
        audioRoomRef.current.send({ type: "correction", correction });
      }
    }
  };

  const enterRoom = async () => {
    if (activeDialog === 'join' && !roomCode.trim()) {
       return toast("Add a room code first");
    }
    setActiveDialog(null);
    setInRoom(true);
    startTimeRef.current = Date.now();
    timerIntervalRef.current = setInterval(updateTimer, 1000);
    
    audioRoomRef.current = new WebRTCRoom(roomCode, userName || 'Guest', (msg) => {
      if (msg.type === "chat" && msg.message) {
        setMessages(prev => [...prev, msg.message]);
      } else if (msg.type === "correction" && msg.correction) {
        setCorrections(prev => [...prev, msg.correction]);
        setMessages(prev => [...prev, {
          speaker: "Corrected English",
          initials: "OK",
          color: "mint",
          time: msg.correction.time,
          text: msg.correction.corrected,
          corrected: true,
        }]);
      } else if (msg.type === "status-update" && msg.from) {
        setPeerStatuses(prev => ({
          ...prev,
          [msg.from]: { micOn: msg.micOn, speakerOn: msg.speakerOn },
        }));
      }
    }, (peers) => setPeers(peers));
    
    await audioRoomRef.current.join();
    
    // Start speech recognition AFTER WebRTC has acquired the microphone
    startSpeechRecognition();
    
    toast("You joined the conversation");
  };

  const leaveRoom = () => {
    stopSpeechRecognition();
    if (audioRoomRef.current) audioRoomRef.current.leave();
    clearInterval(timerIntervalRef.current);
    setInRoom(false);
    setActiveDialog('report');
  };

  const goHome = (e) => {
    if(e) e.preventDefault();
    stopSpeechRecognition();
    if (audioRoomRef.current) audioRoomRef.current.leave();
    clearInterval(timerIntervalRef.current);
    setInRoom(false);
    setActiveDialog(null);
  };

  useEffect(() => {
    if (transcriptPaneRef.current && roomTab === 'transcript') {
       transcriptPaneRef.current.scrollTop = transcriptPaneRef.current.scrollHeight;
    }
  }, [messages, roomTab]);

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(roomCode);
      toast("Room code copied");
    } catch (_) {
      toast(`Room code: ${roomCode}`);
    }
  };

  const copyInvite = async () => {
    const link = `${window.location.origin}${window.location.pathname}?room=${encodeURIComponent(roomCode)}`;
    try {
      await navigator.clipboard.writeText(link);
      toast("Invite link copied - send it to your friends");
    } catch (_) {
      toast(link);
    }
  };
  
  const toggleTheme = () => {
    document.body.classList.toggle("dark");
  };

  return (
    <>
      <Head>
        <title>SpeakBetter - Practice English Together</title>
      </Head>
      
      <div id="toast" className={`toast ${toastMessage ? 'show' : ''}`} role="status" aria-live="polite">{toastMessage}</div>
      <div id="remoteAudio" aria-hidden="true" style={{display: 'none'}}></div>

      {!inRoom && (
        <>
          <header className="site-header">
            <a className="brand" href="#" aria-label="SpeakBetter home">
              <span className="brand-mark"><span></span><span></span><span></span></span>
              <span>Speak<span>Better</span></span>
            </a>
            <nav className="nav-links" aria-label="Main navigation">
              <a href="#how-it-works">How it works</a>
              <a href="#features">Features</a>
              <a href="#stories">Stories</a>
            </nav>
            <div className="header-actions">
              <button className="icon-btn" onClick={toggleTheme} aria-label="Toggle dark mode">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M12 3v2m0 14v2M3 12h2m14 0h2M5.6 5.6 7 7m10 10 1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4" />
                  <circle cx="12" cy="12" r="4" />
                </svg>
              </button>
              <button className="text-btn" onClick={() => setActiveDialog('auth')}>Sign in</button>
              <button className="primary small" onClick={() => setActiveDialog('create')}>
                Start speaking
              </button>
            </div>
          </header>

          <main id="landingView">
            <section className="hero">
              <div className="hero-copy">
                <div className="eyebrow">
                  <span></span> Real conversations. Real progress.
                </div>
                <h1>Speak English<br />with <em>confidence.</em></h1>
                <p className="hero-lead">
                  Practice with others in live voice rooms. Get kind, useful feedback
                  while the conversation flows.
                </p>
                <div className="hero-actions">
                  <button className="primary large" onClick={() => setActiveDialog('create')}>
                    Start a practice room
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d="m9 18 6-6-6-6" />
                    </svg>
                  </button>
                  <button className="secondary large" onClick={() => setActiveDialog('join')}>
                    Join with a code
                  </button>
                </div>
                <div className="trust-row">
                  <div className="avatar-stack">
                    <span className="avatar coral">MK</span>
                    <span className="avatar blue">RA</span>
                    <span className="avatar violet">JL</span>
                    <span className="avatar yellow">+2k</span>
                  </div>
                  <div>
                    <strong>2,000+ learners</strong><span>practiced this week</span>
                  </div>
                </div>
              </div>

              <div className="hero-visual" aria-label="Live practice room preview">
                <div className="ambient one"></div>
                <div className="ambient two"></div>
                <div className="preview-card">
                  <div className="preview-head">
                    <div><span className="live-dot"></span> Conversation in progress</div>
                    <span>08:42</span>
                  </div>
                  <div className="speaker-feature">
                    <div className="avatar-ring">
                      <span className="avatar portrait">AM</span><i></i><i></i><i></i>
                    </div>
                    <div>
                      <span className="speaking-label">SPEAKING NOW</span>
                      <h3>Amara</h3>
                      <div className="waveform">
                        <i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i>
                      </div>
                    </div>
                  </div>
                  <div className="mini-transcript">
                    <div className="mini-avatar">AM</div>
                    <p>
                      <strong>Amara</strong><span>"I have been working here <mark>since three years</mark>."</span>
                    </p>
                  </div>
                  <div className="correction-card">
                    <div className="correction-icon">✓</div>
                    <p>
                      <span>A small improvement</span><strong>"I have been working here <u>for three years</u>."</strong>
                    </p>
                  </div>
                  <div className="preview-footer">
                    <div className="room-faces">
                      <span>JL</span><span>RA</span><span>MK</span><b>+2</b>
                    </div>
                    <div className="control-pair"><span>⌁</span><span>•••</span></div>
                  </div>
                </div>
                <div className="floating-note">
                  <span>✦</span>
                  <p><strong>Natural phrase</strong>Try “That makes sense”</p>
                </div>
              </div>
            </section>

            <section className="logo-strip">
              <p>Learners from teams at</p>
              <div>
                <span>Northstar</span><span>CALM LABS</span><span>MONDAY</span><span>Vertex</span><span>ASTRA</span>
              </div>
            </section>

            <section className="section how" id="how-it-works">
              <div className="section-heading">
                <div className="eyebrow"><span></span> HOW IT WORKS</div>
                <h2>A kinder way to<br /><em>practice speaking.</em></h2>
                <p>
                  No awkward lessons. No red pen. Just good conversations and feedback
                  that helps.
                </p>
              </div>
              <div className="steps">
                <article>
                  <span>01</span>
                  <div className="step-icon mint">⌁</div>
                  <h3>Join a room</h3>
                  <p>
                    Start a private room with friends or meet learners at your level.
                  </p>
                </article>
                <article>
                  <span>02</span>
                  <div className="step-icon peach">◉</div>
                  <h3>Have a real conversation</h3>
                  <p>
                    Talk about topics you care about. We handle the helpful details.
                  </p>
                </article>
                <article>
                  <span>03</span>
                  <div className="step-icon lavender">✦</div>
                  <h3>Grow after every session</h3>
                  <p>
                    See your wins, learn from small mistakes, and know exactly what to
                    practice next.
                  </p>
                </article>
              </div>
            </section>

            <section className="section feature-section" id="features">
              <div className="feature-demo">
                <div className="feature-copy">
                  <div className="eyebrow"><span></span> FEEDBACK THAT FEELS HUMAN</div>
                  <h2>Helpful, not<br /><em>interruptive.</em></h2>
                  <p>
                    SpeakBetter listens quietly and saves thoughtful feedback for the
                    right moment, so you can stay present in the conversation.
                  </p>
                  <ul>
                    <li>
                      <b>✓</b><span><strong>Live transcript</strong>Never lose your train of thought.</span>
                    </li>
                    <li>
                      <b>✓</b><span><strong>Gentle corrections</strong>Clear explanations, without judgment.</span>
                    </li>
                    <li>
                      <b>✓</b><span><strong>Natural alternatives</strong>Sound more fluent, one phrase at a time.</span>
                    </li>
                  </ul>
                </div>
                <div className="feedback-mock">
                  <div className="mock-top">
                    <span>Live feedback</span><span>3 new</span>
                  </div>
                  <div className="mock-row">
                    <span className="avatar coral">AM</span>
                    <p><strong>You said</strong>“I am agree with this idea.”</p>
                    <time>10:24</time>
                  </div>
                  <div className="mock-fix">
                    <small>A clearer way to say it</small>
                    <p>“I <u>agree</u> with this idea.”</p>
                    <span>Because “agree” is already a verb, it doesn’t need “am.”</span>
                  </div>
                  <div className="mock-suggestion">
                    <b>✦</b>
                    <p>
                      <small>Sound more natural</small>You could also say:
                      <strong>“That really resonates with me.”</strong>
                    </p>
                  </div>
                </div>
              </div>
            </section>

            <section className="section stories" id="stories">
              <div className="section-heading centered">
                <div className="eyebrow"><span></span> LEARNER STORIES</div>
                <h2>Small conversations.<br /><em>Big changes.</em></h2>
              </div>
              <div className="story-grid">
                <blockquote>
                  “For the first time, I didn’t freeze in my team meeting. I just
                  spoke.”
                  <footer>
                    <span className="avatar coral">LS</span>
                    <p><strong>Lucía Santos</strong>Product designer · Madrid</p>
                  </footer>
                </blockquote>
                <blockquote>
                  “It feels like practicing with supportive friends, not being
                  tested.”
                  <footer>
                    <span className="avatar blue">HK</span>
                    <p><strong>Hiro Kato</strong>Engineer · Tokyo</p>
                  </footer>
                </blockquote>
                <blockquote>
                  “The session report shows me exactly what to focus on next. That
                  changed everything.”
                  <footer>
                    <span className="avatar violet">NP</span>
                    <p><strong>Nina Patel</strong>Graduate student · London</p>
                  </footer>
                </blockquote>
              </div>
            </section>

            <section className="cta">
              <span className="spark s1">✦</span><span className="spark s2">✦</span><span className="spark s3">✦</span>
              <p>YOUR NEXT CONVERSATION</p>
              <h2>Ready to speak<br />a little <em>better?</em></h2>
              <button className="primary large light" onClick={() => setActiveDialog('create')}>
                Start practicing — it’s free
              </button>
              <small>No credit card · Guest mode available</small>
            </section>
          </main>
        </>
      )}

      {inRoom && (
        <main id="roomView" className="room-view">
          <header className="room-header">
            <a className="brand" href="#" onClick={goHome}>
              <span className="brand-mark"><span></span><span></span><span></span></span>
              <span>Speak<span>Better</span></span>
            </a>
            <div className="room-meta">
              <span className="live-dot"></span><strong>Room: {roomCode}</strong><span id="roomTimer">{roomTimer}</span>
            </div>
            <div className="room-header-actions">
              <button className="secondary compact" onClick={copyInvite}>Invite</button>
              <button className="primary danger compact" onClick={leaveRoom}>
                End session
              </button>
            </div>
          </header>

          <div className="room-layout">
            <aside className={`participants-panel ${!showParticipants ? 'mobile-hidden' : ''}`}>
              <div className="panel-title">
                <p><span>Participants</span><b>{peers.length + 1}</b></p>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button className="mobile-only" onClick={() => setShowParticipants(false)} aria-label="Close participants">×</button>
                  <button aria-label="More options">•••</button>
                </div>
              </div>
              <div className="participant active">
                <span className="avatar coral">{userName.slice(0,2).toUpperCase()}</span>
                <p><strong>{userName}</strong><small>Host {micOn ? '· speaking' : ''}</small></p>
                <div className="status-icons">
                  {!micOn && <span className="status-icon muted" title="Mic off">🔇</span>}
                  {!speakerOn && <span className="status-icon muted" title="Speaker off">🔈</span>}
                  {micOn && <div className="mini-wave"><i></i><i></i><i></i></div>}
                </div>
              </div>
              {peers.map(p => {
                const status = peerStatuses[p.id] || {};
                return (
                  <div className="participant" key={p.id}>
                    <span className="avatar blue">{p.initials}</span>
                    <p><strong>{p.name}</strong><small>Participant{status.micOn ? ' · speaking' : ''}</small></p>
                    <div className="status-icons">
                      {status.micOn === false && <span className="status-icon muted" title="Mic off">🔇</span>}
                      {status.speakerOn === false && <span className="status-icon muted" title="Speaker off">🔈</span>}
                      {status.micOn && <div className="mini-wave"><i></i><i></i><i></i></div>}
                    </div>
                  </div>
                );
              })}
              <div className="topic-card">
                <span>Today’s topic</span>
                <h4>A place that changed you</h4>
                <button id="newTopicBtn">Try another prompt ↗</button>
              </div>
              <div className="connection"><i></i> Connection is excellent</div>
            </aside>

            <section className="conversation-panel">
              <div className="conversation-head">
                <div>
                  <span className="live-pill"><i></i> LIVE</span>
                  <h1>Conversation</h1>
                </div>
                <div className="view-tabs">
                  <button className={roomTab === 'transcript' ? 'active' : ''} onClick={() => setRoomTab('transcript')}>
                    Transcript
                  </button>
                  <button className={roomTab === 'feedback' ? 'active' : ''} onClick={() => setRoomTab('feedback')}>
                    My feedback <b>{corrections.length}</b>
                  </button>
                </div>
              </div>
              
              <div id="transcriptPane" className={`transcript-list ${roomTab !== 'transcript' ? 'hidden' : ''}`} ref={transcriptPaneRef}>
                 {messages.map((m, i) => (
                   <React.Fragment key={i}>
                     <div className={`message ${m.you ? 'you' : ''} ${m.corrected ? 'corrected' : ''}`}>
                       <span className={`avatar ${m.color}`}>{m.initials}</span>
                       <div className="message-content">
                         <div className="message-meta"><strong>{m.speaker}</strong><span>{m.time}</span></div>
                         <p>{m.text}</p>
                       </div>
                       <button className="message-action" aria-label="Message options">•••</button>
                     </div>
                   </React.Fragment>
                 ))}
                 
                 {interimText && (
                   <div className="message you interim">
                     <span className="avatar coral">{(userName || 'You').slice(0,2).toUpperCase()}</span>
                     <div className="message-content">
                       <div className="message-meta"><strong>{userName || 'You'}</strong><span style={{opacity: 0.6}}>Listening...</span></div>
                       <p style={{ opacity: 0.7 }}><i>{interimText}</i></p>
                     </div>
                   </div>
                 )}
                 
                 {streamingCorrection && (
                    <div className="streaming-correction-panel" style={{ marginTop: '12px', padding: '16px', background: 'var(--mint)', borderRadius: '12px', border: '1px solid var(--green)' }}>
                       <div style={{ fontSize: '11px', fontWeight: 'bold', color: 'var(--green-2)', marginBottom: '8px', textTransform: 'uppercase', letterSpacing: '0.05em', display: 'flex', alignItems: 'center' }}>
                          <span className="live-dot" style={{ display: 'inline-block', width: '8px', height: '8px', background: '#d93025', borderRadius: '50%', marginRight: '8px', animation: 'pulse 1.5s infinite' }}></span>
                          Live Grammar Correction
                       </div>
                       <p style={{ margin: '0 0 6px', fontSize: '13px', color: 'var(--muted)' }}><strong>You said:</strong> {streamingCorrection.original}</p>
                       <p style={{ margin: 0, fontSize: '15px', color: 'var(--ink)' }}><strong>Coach:</strong> {streamingCorrection.text}</p>
                    </div>
                 )}
              </div>
              
              <div id="feedbackPane" className={`feedback-list ${roomTab !== 'feedback' ? 'hidden' : ''}`}>
                 {corrections.map((c, i) => (
                    <article key={i} className="feedback-card">
                      <header><span>{c.type}</span><span>{c.time}</span></header>
                      <div className="comparison">
                        <div><small>Original</small><p>{c.original}</p></div>
                        {c.transcript && c.transcript !== c.original && (
                          <div><small>Hinglish transcript</small><p>{c.transcript}</p></div>
                        )}
                        <div><small>Corrected English</small><p>{c.corrected}</p></div>
                      </div>
                      <p className="explanation"><strong>Why:</strong> {c.explanation}</p>
                      {c.alternatives?.length > 0 && (
                        <div className="alternatives">
                          <small>More natural options</small>
                          {c.alternatives.map((alternative, index) => (
                            <p key={index}>{alternative}</p>
                          ))}
                        </div>
                      )}
                    </article>
                 ))}
              </div>

              <div id="interimBubble" className={`interim-bubble ${!interimText ? 'hidden' : ''}`}>
                <span className="avatar coral">{userName.slice(0,2).toUpperCase()}</span>
                <p><small>Listening…</small><span>{interimText}</span></p>
              </div>
              <div className="room-controls">
                <label className="language-select">
                  <span>Speech mode</span>
                  <select
                    value={speechLanguage}
                    onChange={(event) => {
                      const nextLanguage = event.target.value;
                      setSpeechLanguage(nextLanguage);
                      if (micOnRef.current) {
                        stopSpeechRecognition();
                        setTimeout(() => startSpeechRecognition(true, nextLanguage), 300);
                      }
                    }}
                    aria-label="Speech recognition language"
                  >
                    <option value="en-IN">English / Hinglish</option>
                    <option value="hi-IN">Hindi to Hinglish + English</option>
                  </select>
                </label>
                <button
                  id="micBtn"
                  className={`round-control ${micOn ? 'mic-on' : ''}`}
                  onClick={toggleMic}
                  aria-label="Toggle microphone"
                >
                  <svg viewBox="0 0 24 24">
                    <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
                    <path d="M19 10v2a7 7 0 0 1-14 0v-2m7 9v3m-4 0h8" />
                  </svg>
                </button>
                <button
                  id="speakerBtn"
                  className={`round-control ${!speakerOn ? 'speaker-off' : ''}`}
                  onClick={toggleSpeaker}
                  aria-label="Toggle speaker"
                >
                  <svg viewBox="0 0 24 24">
                    {speakerOn ? (
                      <>
                        <path d="M11 5L6 9H2v6h4l5 4V5z" />
                        <path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07" />
                      </>
                    ) : (
                      <>
                        <path d="M11 5L6 9H2v6h4l5 4V5z" />
                        <line x1="23" y1="9" x2="17" y2="15" />
                        <line x1="17" y1="9" x2="23" y2="15" />
                      </>
                    )}
                  </svg>
                </button>
                <button id="handBtn" className="round-control" aria-label="Raise hand">
                  ✋
                </button>
                <button
                  id="coachToggle"
                  className={`round-control ${showCoach ? 'active' : ''}`}
                  onClick={() => setShowCoach(!showCoach)}
                  aria-label="Toggle AI coach"
                >
                  ✦
                </button>
                <button
                  id="participantsToggle"
                  className={`round-control mobile-only ${showParticipants ? 'active' : ''}`}
                  onClick={() => setShowParticipants(!showParticipants)}
                  aria-label="Toggle participants"
                >
                  <svg viewBox="0 0 24 24">
                    <path d="M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z"/>
                    <path d="M18 21a6 6 0 0 0-12 0"/>
                  </svg>
                </button>
                <span id="micHint">{micOn ? "Microphone is on" : "Microphone is muted"}</span>
              </div>
            </section>

            <aside className={`coach-panel ${!showCoach ? 'hidden' : ''} ${showCoach ? 'mobile-active' : ''}`}>
              <div className="coach-head">
                <div className="coach-symbol">✦</div>
                <p>
                  <strong>Your AI coach</strong><span>Quietly helping as you speak</span>
                </p>
                <button onClick={() => setShowCoach(false)} aria-label="Close coach">×</button>
              </div>
              <div className="coach-score">
                <div className="score-ring">
                  <span id="liveScore">{Math.max(72, 90 - corrections.length * 2 + Math.min(messages.length, 8))}</span><small>LIVE SCORE</small>
                </div>
                <p>
                  <strong>You’re speaking clearly</strong><span>Your pace is natural and your ideas are easy to follow.</span>
                </p>
              </div>
              <div className="coach-feed" id="coachFeed">
                {corrections.slice(-3).reverse().map((c, i) => (
                  <article key={i} className="coach-card">
                    <small>{c.type}</small>
                    <p>Try: <strong>“{c.corrected}”</strong></p>
                    <span>{c.explanation}</span>
                  </article>
                ))}
              </div>
              <div className="coach-tip">
                <span>Today’s focus</span>
                <p>
                  Try using linking phrases like <strong>“On top of that…”</strong> to connect your ideas.
                </p>
              </div>
              <button className="coach-details" onClick={() => setActiveDialog('dashboard')}>
                View my progress <span>↗</span>
              </button>
            </aside>
          </div>
        </main>
      )}

      <Modal isOpen={activeDialog === 'join'} onClose={() => setActiveDialog(null)} className="dialog">
        <button className="dialog-close" onClick={() => setActiveDialog(null)}>×</button>
        <div className="dialog-icon">⌁</div>
        <span className="eyebrow centered"><span></span> JOIN A ROOM</span>
        <h2>Let’s get you speaking.</h2>
        <p>Enter the room code your friend shared with you.</p>
        <label>Room code<input value={roomCode} onChange={(e) => setRoomCode(e.target.value.toUpperCase())} maxLength="8" placeholder="e.g. BLOOM42" /></label>
        <label>Your name<input value={userName} onChange={(e) => setUserName(e.target.value)} placeholder="What should we call you?" /></label>
        <button className="primary full" onClick={enterRoom}>Join conversation</button>
        <small>No account needed. Your practice stays private.</small>
      </Modal>

      <Modal isOpen={activeDialog === 'create'} onClose={() => setActiveDialog(null)} className="dialog">
        <button className="dialog-close" onClick={() => setActiveDialog(null)}>×</button>
        <div className="dialog-icon coral-bg">✦</div>
        <span className="eyebrow centered"><span></span> CREATE A ROOM</span>
        <h2>Start a good conversation.</h2>
        <p>Your room is ready. Invite friends, or begin with our demo learners.</p>
        <div className="room-code-box">
          <p><span>YOUR ROOM CODE</span><strong>{roomCode}</strong></p>
          <button onClick={copyCode}>Copy</button>
        </div>
        <label>Your name<input value={userName} onChange={(e) => setUserName(e.target.value)} placeholder="What should we call you?" /></label>
        <button className="primary full" onClick={enterRoom}>Enter practice room</button>
        <small>Microphone permission is requested only when you enter.</small>
      </Modal>

      <Modal isOpen={activeDialog === 'auth'} onClose={() => setActiveDialog(null)} className="dialog auth-dialog">
        <button className="dialog-close" onClick={() => setActiveDialog(null)}>×</button>
        <div className="dialog-icon">◉</div>
        <h2>Welcome back.</h2>
        <p>Sign in to save your progress across sessions.</p>
        <button className="auth-option"><b>G</b> Continue with Google</button>
        <div className="or"><span></span>or<span></span></div>
        <label>Email<input type="email" placeholder="you@example.com" /></label>
        <button className="primary full">Continue with email</button>
        <button className="text-btn guest-auth" onClick={() => setActiveDialog('create')}>
          Continue as a guest
        </button>
      </Modal>

      <Modal isOpen={activeDialog === 'report'} onClose={() => setActiveDialog(null)} className="report-dialog">
        <button className="dialog-close" onClick={goHome}>×</button>
        <div className="report-cover">
          <span className="eyebrow"><span></span> SESSION COMPLETE</span>
          <h2>You showed up and spoke.<br /><em>That matters.</em></h2>
          <p>Here’s what moved forward in today’s conversation.</p>
        </div>
        <div className="report-body">
          <div className="report-stats">
            <div><strong>{roomTimer}</strong><span>Speaking time</span></div>
            <div><strong>{messages.filter((m) => m.you).length}</strong><span>Sentences</span></div>
            <div><strong>{corrections.length}</strong><span>Small corrections</span></div>
            <div><strong>86</strong><span>Confidence score</span></div>
          </div>
          <div className="score-bars">
            <h3>Your progress today</h3>
            <div><span>Grammar <b>84</b></span><i><u style={{ width: "84%" }}></u></i></div>
            <div><span>Fluency <b>89</b></span><i><u style={{ width: "89%" }}></u></i></div>
            <div><span>Vocabulary <b>78</b></span><i><u style={{ width: "78%" }}></u></i></div>
            <div><span>Pronunciation <b>86</b></span><i><u style={{ width: "86%" }}></u></i></div>
          </div>
          <div className="report-columns">
            <section>
              <h3>What to practice next</h3>
              <div className="learning-item">
                <b>01</b>
                <p><strong>Past tense stories</strong><span>Practice keeping your verbs in the past when describing memories.</span></p>
              </div>
              <div className="learning-item">
                <b>02</b>
                <p><strong>Natural connectors</strong><span>Use “On top of that” and “As a result” to link ideas.</span></p>
              </div>
            </section>
            <section>
              <h3>Words to take with you</h3>
              <div className="word-chips">
                <span>memorable</span><span>transformative</span><span>welcoming</span><span>eye-opening</span><span>resilient</span>
              </div>
              <h3 className="mt">Your strongest moment</h3>
              <blockquote>
                “It made me realize that home can be a feeling, not only a place.”
              </blockquote>
            </section>
          </div>
          <div className="export-row">
            <button className="secondary" onClick={() => window.print()}>Save report as PDF</button>
            <button className="primary" onClick={goHome}>Done</button>
          </div>
        </div>
      </Modal>

      <Modal isOpen={activeDialog === 'dashboard'} onClose={() => setActiveDialog(null)} className="report-dialog dashboard-dialog">
        <button className="dialog-close" onClick={() => setActiveDialog(null)}>×</button>
        <div className="dashboard-head">
          <span className="eyebrow"><span></span> YOUR PROGRESS</span>
          <h2>Every conversation<br />adds up.</h2>
          <p>Seven practice sessions and a lot more confidence.</p>
        </div>
        <div className="dashboard-body">
          <div className="dashboard-score">
            <div className="score-ring large">
              <span>84</span><small>OVERALL</small>
            </div>
            <p>
              <strong>Up 12 points this month</strong><span>Your fluency is improving fastest. Keep giving yourself time to finish each thought.</span>
            </p>
          </div>
          <div className="metric-grid">
            <div><span>Grammar</span><strong>84</strong><small>↑ 8</small></div>
            <div><span>Fluency</span><strong>89</strong><small>↑ 14</small></div>
            <div><span>Vocabulary</span><strong>78</strong><small>↑ 9</small></div>
            <div><span>Pronunciation</span><strong>86</strong><small>↑ 11</small></div>
          </div>
          <div className="practice-chart">
            <h3>Practice this month</h3>
            <div className="bars">
              <i style={{ height: "32%" }}></i><i style={{ height: "46%" }}></i><i style={{ height: "24%" }}></i><i style={{ height: "68%" }}></i><i style={{ height: "52%" }}></i><i style={{ height: "84%" }}></i><i style={{ height: "72%" }}></i>
            </div>
            <div className="bar-labels"><span>Jun 1</span><span>Today</span></div>
          </div>
        </div>
      </Modal>
    </>
  );
}
