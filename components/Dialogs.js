import { useEffect, useRef } from 'react';

export default function Dialogs({
  activeDialog,
  setActiveDialog,
  roomCode,
  setRoomCode,
  userName,
  setUserName,
  onEnterRoom,
  messages,
  corrections
}) {
  const joinRef = useRef(null);
  const createRef = useRef(null);
  const authRef = useRef(null);
  const reportRef = useRef(null);
  const dashboardRef = useRef(null);

  useEffect(() => {
    const dialogs = {
      joinDialog: joinRef.current,
      createDialog: createRef.current,
      authDialog: authRef.current,
      reportDialog: reportRef.current,
      dashboardDialog: dashboardRef.current
    };

    Object.entries(dialogs).forEach(([id, dialog]) => {
      if (dialog) {
        if (activeDialog === id) {
          if (!dialog.open) dialog.showModal();
        } else {
          if (dialog.open) dialog.close();
        }
      }
    });
  }, [activeDialog]);

  const close = () => setActiveDialog(null);

  const handleJoin = () => {
    if (!roomCode.trim()) return;
    onEnterRoom(userName, roomCode);
  };

  const handleCreate = () => {
    onEnterRoom(userName, roomCode);
  };

  return (
    <>
      <dialog id="joinDialog" className="dialog" ref={joinRef}>
        <button className="dialog-close" onClick={close}>×</button>
        <div className="dialog-icon">⌁</div><span className="eyebrow centered"><span></span> JOIN A ROOM</span>
        <h2>Let’s get you speaking.</h2><p>Enter the room code your friend shared with you.</p>
        <label>Room code<input id="roomCode" maxLength="8" placeholder="e.g. BLOOM42" value={roomCode} onChange={e => setRoomCode(e.target.value)} /></label>
        <label>Your name<input id="joinName" placeholder="What should we call you?" value={userName} onChange={e => setUserName(e.target.value)} /></label>
        <button className="primary full" id="joinRoomConfirm" onClick={handleJoin}>Join conversation</button>
        <small>No account needed. Your practice stays private.</small>
      </dialog>

      <dialog id="createDialog" className="dialog" ref={createRef}>
        <button className="dialog-close" onClick={close}>×</button>
        <div className="dialog-icon coral-bg">✦</div><span className="eyebrow centered"><span></span> CREATE A ROOM</span>
        <h2>Start a good conversation.</h2><p>Your room is ready. Invite friends, or begin with our demo learners.</p>
        <div className="room-code-box"><p><span>YOUR ROOM CODE</span><strong>{roomCode}</strong></p><button onClick={() => navigator.clipboard.writeText(roomCode)}>Copy</button></div>
        <label>Your name<input id="createName" placeholder="What should we call you?" value={userName} onChange={e => setUserName(e.target.value)} /></label>
        <button className="primary full" id="enterRoomConfirm" onClick={handleCreate}>Enter practice room</button>
        <small>Microphone permission is requested only when you enter.</small>
      </dialog>

      <dialog id="authDialog" className="dialog auth-dialog" ref={authRef}>
        <button className="dialog-close" onClick={close}>×</button>
        <div className="dialog-icon">◉</div><h2>Welcome back.</h2><p>Sign in to save your progress across sessions.</p>
        <button className="auth-option"><b>G</b> Continue with Google</button><div className="or"><span></span>or<span></span></div>
        <label>Email<input type="email" placeholder="you@example.com" /></label><button className="primary full">Continue with email</button>
        <button className="text-btn guest-auth" onClick={() => setActiveDialog('createDialog')}>Continue as a guest</button>
      </dialog>

      <dialog id="reportDialog" className="report-dialog" ref={reportRef}>
        <button className="dialog-close" onClick={close}>×</button>
        <div className="report-cover"><span className="eyebrow"><span></span> SESSION COMPLETE</span><h2>You showed up and spoke.<br/><em>That matters.</em></h2><p>Here’s what moved forward in today’s conversation.</p></div>
        <div className="report-body">
          <div className="report-stats">
            <div><strong id="reportTime">08:42</strong><span>Speaking time</span></div>
            <div><strong id="reportSentences">{messages.filter(m => m.you).length}</strong><span>Sentences</span></div>
            <div><strong id="reportCorrections">{corrections.length}</strong><span>Small corrections</span></div>
            <div><strong>86</strong><span>Confidence score</span></div>
          </div>
          <div className="score-bars">
            <h3>Your progress today</h3>
            <div><span>Grammar <b>84</b></span><i><u style={{width: '84%'}}></u></i></div>
            <div><span>Fluency <b>89</b></span><i><u style={{width: '89%'}}></u></i></div>
            <div><span>Vocabulary <b>78</b></span><i><u style={{width: '78%'}}></u></i></div>
            <div><span>Pronunciation <b>86</b></span><i><u style={{width: '86%'}}></u></i></div>
          </div>
          <div className="report-columns">
            <section><h3>What to practice next</h3><div className="learning-item"><b>01</b><p><strong>Past tense stories</strong><span>Practice keeping your verbs in the past when describing memories.</span></p></div><div className="learning-item"><b>02</b><p><strong>Natural connectors</strong><span>Use “On top of that” and “As a result” to link ideas.</span></p></div></section>
            <section><h3>Words to take with you</h3><div className="word-chips"><span>memorable</span><span>transformative</span><span>welcoming</span><span>eye-opening</span><span>resilient</span></div><h3 className="mt">Your strongest moment</h3><blockquote>“It made me realize that home can be a feeling, not only a place.”</blockquote></section>
          </div>
          <div className="export-row">
            <button className="secondary" onClick={() => {
              const content = messages.map(m => `[${m.time}] ${m.speaker}: ${m.text}`).join("\n");
              const blob = new Blob([content], { type: "text/plain" });
              const url = URL.createObjectURL(blob);
              const link = document.createElement("a");
              link.href = url; link.download = "speakbetter-transcript.txt"; link.click();
            }}>Download transcript</button>
            <button className="secondary" onClick={() => {
              const content = "Time,Type,Original,Corrected,Explanation\n" + corrections.map(c => [c.time,c.type,c.original,c.corrected,c.explanation].map(v => `"${String(v).replace(/"/g,'""')}"`).join(",")).join("\n");
              const blob = new Blob([content], { type: "text/csv" });
              const url = URL.createObjectURL(blob);
              const link = document.createElement("a");
              link.href = url; link.download = "speakbetter-corrections.csv"; link.click();
            }}>Export corrections</button>
            <button className="primary" onClick={() => window.print()}>Save report as PDF</button>
          </div>
        </div>
      </dialog>

      <dialog id="dashboardDialog" className="report-dialog dashboard-dialog" ref={dashboardRef}>
        <button className="dialog-close" onClick={close}>×</button>
        <div className="dashboard-head"><span className="eyebrow"><span></span> YOUR PROGRESS</span><h2>Every conversation<br/>adds up.</h2><p>Seven practice sessions and a lot more confidence.</p></div>
        <div className="dashboard-body">
          <div className="dashboard-score"><div className="score-ring large"><span>84</span><small>OVERALL</small></div><p><strong>Up 12 points this month</strong><span>Your fluency is improving fastest. Keep giving yourself time to finish each thought.</span></p></div>
          <div className="metric-grid"><div><span>Grammar</span><strong>84</strong><small>↑ 8</small></div><div><span>Fluency</span><strong>89</strong><small>↑ 14</small></div><div><span>Vocabulary</span><strong>78</strong><small>↑ 9</small></div><div><span>Pronunciation</span><strong>86</strong><small>↑ 11</small></div></div>
          <div className="practice-chart"><h3>Practice this month</h3><div className="bars"><i style={{height: '32%'}}></i><i style={{height: '46%'}}></i><i style={{height: '24%'}}></i><i style={{height: '68%'}}></i><i style={{height: '52%'}}></i><i style={{height: '84%'}}></i><i style={{height: '72%'}}></i></div><div className="bar-labels"><span>Jun 1</span><span>Today</span></div></div>
        </div>
      </dialog>
    </>
  );
}
