export default function LandingView({ onJoin, onCreate, onSignIn, toggleTheme }) {
  return (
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
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v2m0 14v2M3 12h2m14 0h2M5.6 5.6 7 7m10 10 1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4"/><circle cx="12" cy="12" r="4"/></svg>
          </button>
          <button className="text-btn" onClick={onSignIn}>Sign in</button>
          <button className="primary small" onClick={onCreate}>Start speaking</button>
        </div>
      </header>

      <main id="landingView">
        <section className="hero">
          <div className="hero-copy">
            <div className="eyebrow"><span></span> Real conversations. Real progress.</div>
            <h1>Speak English<br/>with <em>confidence.</em></h1>
            <p className="hero-lead">Practice with others in live voice rooms. Get kind, useful feedback while the conversation flows.</p>
            <div className="hero-actions">
              <button className="primary large" onClick={onCreate}>
                Start a practice room
                <svg viewBox="0 0 24 24" aria-hidden="true" style={{fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round'}}><path d="m9 18 6-6-6-6"/></svg>
              </button>
              <button className="secondary large" onClick={onJoin}>Join with a code</button>
            </div>
            <div className="trust-row">
              <div className="avatar-stack">
                <span className="avatar coral">MK</span>
                <span className="avatar blue">RA</span>
                <span className="avatar violet">JL</span>
                <span className="avatar yellow">+2k</span>
              </div>
              <div><strong>2,000+ learners</strong><span>practiced this week</span></div>
            </div>
          </div>

          <div className="hero-visual" aria-label="Live practice room preview">
            <div className="ambient one"></div><div className="ambient two"></div>
            <div className="preview-card">
              <div className="preview-head">
                <div><span className="live-dot"></span> Conversation in progress</div>
                <span>08:42</span>
              </div>
              <div className="speaker-feature">
                <div className="avatar-ring"><span className="avatar portrait">AM</span><i></i><i></i><i></i></div>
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
                <p><strong>Amara</strong><span>"I have been working here <mark>since three years</mark>."</span></p>
              </div>
              <div className="correction-card">
                <div className="correction-icon">✓</div>
                <p><span>A small improvement</span><strong>"I have been working here <u>for three years</u>."</strong></p>
              </div>
              <div className="preview-footer">
                <div className="room-faces"><span>JL</span><span>RA</span><span>MK</span><b>+2</b></div>
                <div className="control-pair"><span>⌁</span><span>•••</span></div>
              </div>
            </div>
            <div className="floating-note"><span>✦</span><p><strong>Natural phrase</strong>Try “That makes sense”</p></div>
          </div>
        </section>

        <section className="logo-strip">
          <p>Learners from teams at</p>
          <div><span>Northstar</span><span>CALM LABS</span><span>MONDAY</span><span>Vertex</span><span>ASTRA</span></div>
        </section>

        <section className="section how" id="how-it-works">
          <div className="section-heading">
            <div className="eyebrow"><span></span> HOW IT WORKS</div>
            <h2>A kinder way to<br/><em>practice speaking.</em></h2>
            <p>No awkward lessons. No red pen. Just good conversations and feedback that helps.</p>
          </div>
          <div className="steps">
            <article><span>01</span><div className="step-icon mint">⌁</div><h3>Join a room</h3><p>Start a private room with friends or meet learners at your level.</p></article>
            <article><span>02</span><div className="step-icon peach">◉</div><h3>Have a real conversation</h3><p>Talk about topics you care about. We handle the helpful details.</p></article>
            <article><span>03</span><div className="step-icon lavender">✦</div><h3>Grow after every session</h3><p>See your wins, learn from small mistakes, and know exactly what to practice next.</p></article>
          </div>
        </section>

        <section className="section feature-section" id="features">
          <div className="feature-demo">
            <div className="feature-copy">
              <div className="eyebrow"><span></span> FEEDBACK THAT FEELS HUMAN</div>
              <h2>Helpful, not<br/><em>interruptive.</em></h2>
              <p>SpeakBetter listens quietly and saves thoughtful feedback for the right moment, so you can stay present in the conversation.</p>
              <ul>
                <li><b>✓</b><span><strong>Live transcript</strong>Never lose your train of thought.</span></li>
                <li><b>✓</b><span><strong>Gentle corrections</strong>Clear explanations, without judgment.</span></li>
                <li><b>✓</b><span><strong>Natural alternatives</strong>Sound more fluent, one phrase at a time.</span></li>
              </ul>
            </div>
            <div className="feedback-mock">
              <div className="mock-top"><span>Live feedback</span><span>3 new</span></div>
              <div className="mock-row"><span className="avatar coral">AM</span><p><strong>You said</strong>“I am agree with this idea.”</p><time>10:24</time></div>
              <div className="mock-fix"><small>A clearer way to say it</small><p>“I <u>agree</u> with this idea.”</p><span>Because “agree” is already a verb, it doesn’t need “am.”</span></div>
              <div className="mock-suggestion"><b>✦</b><p><small>Sound more natural</small>You could also say: <strong>“That really resonates with me.”</strong></p></div>
            </div>
          </div>
        </section>

        <section className="section stories" id="stories">
          <div className="section-heading centered"><div className="eyebrow"><span></span> LEARNER STORIES</div><h2>Small conversations.<br/><em>Big changes.</em></h2></div>
          <div className="story-grid">
            <blockquote>“For the first time, I didn’t freeze in my team meeting. I just spoke.”<footer><span className="avatar coral">LS</span><p><strong>Lucía Santos</strong>Product designer · Madrid</p></footer></blockquote>
            <blockquote>“It feels like practicing with supportive friends, not being tested.”<footer><span className="avatar blue">HK</span><p><strong>Hiro Kato</strong>Engineer · Tokyo</p></footer></blockquote>
            <blockquote>“The session report shows me exactly what to focus on next. That changed everything.”<footer><span className="avatar violet">NP</span><p><strong>Nina Patel</strong>Graduate student · London</p></footer></blockquote>
          </div>
        </section>

        <section className="cta">
          <span className="spark s1">✦</span><span className="spark s2">✦</span><span className="spark s3">✦</span>
          <p>YOUR NEXT CONVERSATION</p>
          <h2>Ready to speak<br/>a little <em>better?</em></h2>
          <button className="primary large light" onClick={onCreate}>Start practicing — it’s free</button>
          <small>No credit card · Guest mode available</small>
        </section>
      </main>
    </>
  );
}
