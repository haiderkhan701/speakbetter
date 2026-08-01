import { useState, useEffect, useRef } from 'react';

export default function RoomView({
  userName,
  roomCode,
  messages,
  corrections,
  onLeave,
  onHome,
  onInvite,
  micOn,
  toggleMic,
  interimText,
  openDashboard
}) {
  const [activeTab, setActiveTab] = useState('transcript');
  const [coachVisible, setCoachVisible] = useState(true);
  const [handRaised, setHandRaised] = useState(false);
  const [topicIndex, setTopicIndex] = useState(0);
  const [timer, setTimer] = useState(0);
  const transcriptRef = useRef(null);

  const topics = [
    "A place that changed you",
    "A small risk that paid off",
    "The best advice you received",
    "A tradition you want to keep",
    "Something you recently learned"
  ];

  useEffect(() => {
    const interval = setInterval(() => setTimer(t => t + 1), 1000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if (transcriptRef.current) {
      transcriptRef.current.scrollTop = transcriptRef.current.scrollHeight;
    }
  }, [messages]);

  const formatTimer = (seconds) => {
    return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
  };

  const highlightDifference = (original, corrected) => {
    if (original === corrected) return original;
    const originalWords = original.split(" ");
    const correctedSet = new Set(corrected.toLowerCase().replace(/[.,!?]/g, "").split(" "));
    return originalWords.map((word, i) => {
      const clean = word.toLowerCase().replace(/[.,!?]/g, "");
      return correctedSet.has(clean) ? (
        <span key={i}>{word} </span>
      ) : (
        <mark key={i}>{word} </mark>
      );
    });
  };

  const score = Math.max(72, 90 - corrections.length * 2 + Math.min(messages.length, 8));

  return (
    <main id="roomView" className="room-view">
      <header className="room-header">
        <a className="brand" href="#" onClick={(e) => { e.preventDefault(); onHome(); }}>
          <span className="brand-mark"><span></span><span></span><span></span></span>
          <span>Speak<span>Better</span></span>
        </a>
        <div className="room-meta"><span className="live-dot"></span><strong>Morning conversation</strong><span id="roomTimer">{formatTimer(timer)}</span></div>
        <div className="room-header-actions">
          <button className="secondary compact" onClick={onInvite}>Invite</button>
          <button className="primary danger compact" onClick={onLeave}>End session</button>
        </div>
      </header>

      <div className="room-layout">
        <aside className="participants-panel">
          <div className="panel-title"><p><span>Participants</span><b>4</b></p><button aria-label="More options">•••</button></div>
          <div className="participant active"><span className="avatar coral">{userName.slice(0,2).toUpperCase()}</span><p><strong>{userName}</strong><small>Host · speaking</small></p><div className="mini-wave"><i></i><i></i><i></i></div></div>
          <div className="participant"><span className="avatar blue">AM</span><p><strong>Amara</strong><small>Upper intermediate</small></p><span className="mic-state">⌁</span></div>
          <div className="participant"><span className="avatar violet">RA</span><p><strong>Ravi</strong><small>Intermediate</small></p><span className="mic-state">⌁</span></div>
          <div className="participant"><span className="avatar yellow">JL</span><p><strong>Julia</strong><small>Advanced</small></p><span className="mic-state muted">⊘</span></div>
          <div className="topic-card"><span>Today’s topic</span><h4>{topics[topicIndex]}</h4><button onClick={() => setTopicIndex((topicIndex + 1) % topics.length)}>Try another prompt ↗</button></div>
          <div className="connection"><i></i> Connection is excellent</div>
        </aside>

        <section className="conversation-panel">
          <div className="conversation-head">
            <div><span className="live-pill"><i></i> LIVE</span><h1>Conversation</h1></div>
            <div className="view-tabs">
              <button className={activeTab === 'transcript' ? 'active' : ''} onClick={() => setActiveTab('transcript')}>Transcript</button>
              <button className={activeTab === 'feedback' ? 'active' : ''} onClick={() => setActiveTab('feedback')}>My feedback <b>{corrections.length}</b></button>
            </div>
          </div>
          
          <div id="transcriptPane" className={`transcript-list ${activeTab !== 'transcript' ? 'hidden' : ''}`} ref={transcriptRef}>
            {messages.map((message, i) => {
              const correction = corrections.find(c => c.original === message.text);
              return (
                <div key={i}>
                  <div className={`message ${message.you ? "you" : ""} ${message.corrected ? "corrected" : ""}`}>
                    <span className={`avatar ${message.color}`}>{message.initials}</span>
                    <div className="message-content">
                      <div className="message-meta"><strong>{message.speaker}</strong><span>{message.time}</span></div>
                      <p>{message.corrected ? message.text : correction ? highlightDifference(message.text, correction.corrected) : message.text}</p>
                    </div>
                    <button className="message-action" aria-label="Message options">•••</button>
                  </div>
                  {correction && !message.corrected && (
                    <div className="inline-correction">
                      <small>Why this is better · {correction.type}</small>
                      <span>{correction.explanation}</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div id="feedbackPane" className={`feedback-list ${activeTab !== 'feedback' ? 'hidden' : ''}`}>
            {corrections.map((item, i) => (
              <article className="feedback-card" key={i}>
                <header><span>{item.type}</span><span>{item.time}</span></header>
                <div className="comparison"><div><small>Original</small><p>{item.original}</p></div><div><small>Corrected English</small><p>{item.corrected}</p></div></div>
                <p className="explanation"><strong>Why:</strong> {item.explanation}</p>
              </article>
            ))}
          </div>

          <div id="interimBubble" className={`interim-bubble ${!interimText ? 'hidden' : ''}`}>
            <span className="avatar coral">{userName.slice(0,2).toUpperCase()}</span>
            <p><small>Listening…</small><span>{interimText}</span></p>
          </div>

          <div className="room-controls">
            <button className={`round-control ${micOn ? 'mic-on' : ''}`} aria-label="Mute microphone" onClick={toggleMic}>
              <svg viewBox="0 0 24 24" style={{fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round'}}>
                <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/>
                <path d="M19 10v2a7 7 0 0 1-14 0v-2m7 9v3m-4 0h8"/>
              </svg>
            </button>
            <button className={`round-control ${handRaised ? 'active' : ''}`} aria-label="Raise hand" onClick={() => setHandRaised(!handRaised)}>✋</button>
            <button className={`round-control ${coachVisible ? 'active' : ''}`} aria-label="Toggle AI coach" onClick={() => setCoachVisible(!coachVisible)}>✦</button>
            <span>{micOn ? "Microphone is on" : "Microphone is muted"}</span>
          </div>
        </section>

        <aside className={`coach-panel ${!coachVisible ? 'hidden' : ''}`}>
          <div className="coach-head"><div className="coach-symbol">✦</div><p><strong>Your AI coach</strong><span>Quietly helping as you speak</span></p><button onClick={() => setCoachVisible(false)} aria-label="Close coach">×</button></div>
          <div className="coach-score">
            <div className="score-ring"><span>{score}</span><small>LIVE SCORE</small></div>
            <p><strong>You’re speaking clearly</strong><span>Your pace is natural and your ideas are easy to follow.</span></p>
          </div>
          <div className="coach-feed">
            {corrections.slice(-3).reverse().map((item, i) => (
              <article className="coach-card" key={i}>
                <small>{item.type}</small>
                <p>Try: <strong>“{item.corrected}”</strong></p>
                <span>{item.explanation}</span>
              </article>
            ))}
          </div>
          <div className="coach-tip"><span>Today’s focus</span><p>Try using linking phrases like <strong>“On top of that…”</strong> to connect your ideas.</p></div>
          <button className="coach-details" onClick={openDashboard}>View my progress <span>↗</span></button>
        </aside>
      </div>
    </main>
  );
}
