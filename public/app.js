const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

const state = {
  inRoom: false,
  roomCode: new URLSearchParams(location.search).get("room") || Math.random().toString(36).substring(2, 8).toUpperCase(),
  userName: "You",
  micOn: false,
  listening: false,
  startTime: null,
  timer: null,
  corrections: [],
  messages: [
    {
      speaker: "Amara",
      initials: "AM",
      color: "blue",
      time: "10:21",
      text: "I think a place can change you when it gives you a completely new perspective.",
    },
    {
      speaker: "Ravi",
      initials: "RA",
      color: "violet",
      time: "10:22",
      text: "For me, it was my first visit to the mountains. I had never seen anything so quiet.",
    },
    {
      speaker: "Julia",
      initials: "JL",
      color: "yellow",
      time: "10:23",
      text: "That makes sense. Sometimes silence helps us notice what we have been missing.",
    },
    {
      speaker: "You",
      initials: "YO",
      color: "coral",
      time: "10:24",
      text: "I am agree with that. My hometown made me feel more confident.",
      you: true,
    },
  ],
};

class RoomSignalChannel {
  constructor(roomCode, clientId, handler) {
    this.roomCode = roomCode;
    this.clientId = clientId;
    this.local =
      location.protocol === "file:"
        ? new BroadcastChannel(`speakbetter-${roomCode}`)
        : null;
    this.events =
      location.protocol !== "file:"
        ? new EventSource(
            `/api/events?room=${encodeURIComponent(roomCode)}&id=${encodeURIComponent(clientId)}`,
          )
        : null;
    this.queue = [];
    if (this.local) this.local.onmessage = handler;
    if (this.events) {
      this.events.onmessage = (event) =>
        handler({ data: JSON.parse(event.data) });
      this.events.onopen = () =>
        this.queue.splice(0).forEach((message) => this.postMessage(message));
    }
  }
  postMessage(message) {
    if (this.local) return this.local.postMessage(message);
    if (this.events?.readyState !== EventSource.OPEN)
      return this.queue.push(message);
    fetch("/api/signal", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ room: this.roomCode, ...message }),
    }).catch(() => {});
  }
  close() {
    this.local?.close();
    this.events?.close();
  }
}

class WebRTCRoom {
  constructor(roomCode) {
    this.roomCode = roomCode;
    this.id = crypto.randomUUID
      ? crypto.randomUUID()
      : Math.random().toString(36).slice(2);
    this.peers = new Map();
    this.dataChannels = new Map();
    this.channel = null;
    this.stream = null;
  }

  async join() {
    this.channel = new RoomSignalChannel(this.roomCode, this.id, (event) =>
      this.handleSignal(event.data),
    );
    this.channel.postMessage({ type: "join", from: this.id });
    if (!navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection)
      return;
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
        video: false,
      });
    } catch (_) {
      toast(
        "Microphone access was not enabled. You can still explore the room.",
      );
    }
  }

  async createPeer(peerId, initiator) {
    if (this.peers.has(peerId)) return this.peers.get(peerId);
    const peer = new RTCPeerConnection({
      iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
    });
    this.peers.set(peerId, peer);

    peer.ondatachannel = (event) => this.setupDataChannel(peerId, event.channel);

    this.stream
      ?.getTracks()
      .forEach((track) => peer.addTrack(track, this.stream));
    peer.onicecandidate = (event) =>
      event.candidate &&
      this.send({ type: "ice", to: peerId, candidate: event.candidate });
    peer.ontrack = (event) => {
      let audio = document.getElementById(`audio-${peerId}`);
      if (!audio) {
        audio = document.createElement("audio");
        audio.id = `audio-${peerId}`;
        audio.autoplay = true;
        $("#remoteAudio").appendChild(audio);
      }
      audio.srcObject = event.streams[0];
    };
    if (initiator) {
      const dc = peer.createDataChannel("data");
      this.setupDataChannel(peerId, dc);
      await peer.setLocalDescription(await peer.createOffer());
      this.send({
        type: "offer",
        to: peerId,
        description: peer.localDescription,
      });
    }
    return peer;
  }

  setupDataChannel(peerId, dc) {
    this.dataChannels.set(peerId, dc);
    dc.onmessage = (event) => {
      try {
        const message = JSON.parse(event.data);
        this.handleDataMessage(message);
      } catch (_) {}
    };
    dc.onclose = () => this.dataChannels.delete(peerId);
  }

  handleDataMessage(message) {
    if (message.type === "chat" && message.message) {
      state.messages.push(message.message);
      renderAll();
      return;
    }
    if (message.type === "correction" && message.correction) {
      state.corrections.push(message.correction);
      state.messages.push({
        speaker: "SpeakBetter correction",
        initials: "✓",
        color: "mint",
        time: message.correction.time,
        text: message.correction.corrected,
        corrected: true,
      });
      renderAll();
      return;
    }
  }

  async handleSignal(message) {
    if (
      !message ||
      message.from === this.id ||
      (message.to && message.to !== this.id)
    )
      return;
    if (message.type === "leave") {
      this.peers.get(message.from)?.close();
      this.peers.delete(message.from);
      this.dataChannels.get(message.from)?.close();
      this.dataChannels.delete(message.from);
      const audio = document.getElementById(`audio-${message.from}`);
      if (audio) audio.remove();
      return;
    }
    if (message.type === "join") {
      await this.createPeer(message.from, true);
      return;
    }
    const peer = await this.createPeer(message.from, false);
    if (message.type === "offer") {
      await peer.setRemoteDescription(message.description);
      await peer.setLocalDescription(await peer.createAnswer());
      this.send({
        type: "answer",
        to: message.from,
        description: peer.localDescription,
      });
    } else if (message.type === "answer") {
      await peer.setRemoteDescription(message.description);
    } else if (message.type === "ice" && message.candidate) {
      try {
        await peer.addIceCandidate(message.candidate);
      } catch (_) {}
    }
  }

  send(message) {
    if (["offer", "answer", "ice"].includes(message.type)) {
      this.channel?.postMessage({ ...message, from: this.id });
    } else {
      const data = JSON.stringify({ ...message, from: this.id });
      this.dataChannels.forEach((dc) => {
        if (dc.readyState === "open") dc.send(data);
      });
    }
  }
  setMuted(muted) {
    this.stream?.getAudioTracks().forEach((track) => {
      track.enabled = !muted;
    });
  }
  leave() {
    this.peers.forEach((peer) => peer.close());
    this.peers.clear();
    this.dataChannels.forEach((dc) => dc.close());
    this.dataChannels.clear();
    this.stream?.getTracks().forEach((track) => track.stop());
    this.channel?.close();
    const audioContainer = document.getElementById("remoteAudio");
    if (audioContainer) audioContainer.innerHTML = "";
  }
}

let audioRoom;



const seedCorrection = {
  original: "I am agree with that. My hometown made me feel more confident.",
  corrected: "I agree with that. My hometown made me feel more confident.",
  explanation: "“Agree” is already a verb, so it doesn’t need “am.”",
  type: "Verb form",
  time: "10:24",
};
state.corrections.push(seedCorrection);
state.messages.push({
  speaker: "SpeakBetter correction",
  initials: "OK",
  color: "mint",
  time: "10:24",
  text: seedCorrection.corrected,
  corrected: true,
});

function toast(message) {
  const el = $("#toast");
  el.textContent = message;
  el.classList.add("show");
  clearTimeout(el._timer);
  el._timer = setTimeout(() => el.classList.remove("show"), 2400);
}

function openDialog(id) {
  $(id).showModal();
}
function closeDialogs() {
  $$("dialog[open]").forEach((dialog) => dialog.close());
}
function now() {
  return new Date().toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function renderTranscript() {
  const list = $("#transcriptPane");
  list.innerHTML = "";
  state.messages.forEach((message) => {
    const wrapper = document.createElement("div");
    const correction = state.corrections.find(
      (c) => c.original === message.text,
    );
    const highlighted = message.corrected
      ? escapeHtml(message.text)
      : correction
        ? highlightDifference(message.text, correction.corrected)
        : escapeHtml(message.text);
    wrapper.innerHTML = `
      <div class="message ${message.you ? "you" : ""} ${message.corrected ? "corrected" : ""}">
        <span class="avatar ${message.color}">${message.initials}</span>
        <div class="message-content">
          <div class="message-meta"><strong>${message.speaker}</strong><span>${message.time}</span></div>
          <p>${highlighted}</p>
        </div>
        <button class="message-action" aria-label="Message options">•••</button>
      </div>
      ${correction && !message.corrected ? `<div class="inline-correction"><small>Why this is better · ${correction.type}</small><span>${escapeHtml(correction.explanation)}</span></div>` : ""}
    `;
    list.appendChild(wrapper);
  });
  if (list.dataset.keepPosition !== "true") list.scrollTop = list.scrollHeight;
}

function renderFeedback() {
  const pane = $("#feedbackPane");
  pane.innerHTML = state.corrections
    .map(
      (item, index) => `
    <article class="feedback-card">
      <header><span>${item.type}</span><span>${item.time}</span></header>
      <div class="comparison"><div><small>Original</small><p>${escapeHtml(item.original)}</p></div><div><small>Corrected English</small><p>${escapeHtml(item.corrected)}</p></div></div>
      <p class="explanation"><strong>Why:</strong> ${escapeHtml(item.explanation)}</p>
    </article>`,
    )
    .join("");
  $("#feedbackCount").textContent = state.corrections.length;
}

function renderCoach() {
  const feed = $("#coachFeed");
  const cards = state.corrections.slice(-3).reverse();
  feed.innerHTML = cards
    .map(
      (item) => `
    <article class="coach-card"><small>${item.type}</small><p>Try: <strong>“${escapeHtml(item.corrected)}”</strong></p><span>${escapeHtml(item.explanation)}</span></article>
  `,
    )
    .join("");
}

function highlightDifference(original, corrected) {
  if (original === corrected) return escapeHtml(original);
  const originalWords = original.split(" ");
  const correctedSet = new Set(
    corrected
      .toLowerCase()
      .replace(/[.,!?]/g, "")
      .split(" "),
  );
  return originalWords
    .map((word) =>
      correctedSet.has(word.toLowerCase().replace(/[.,!?]/g, ""))
        ? escapeHtml(word)
        : `<mark>${escapeHtml(word)}</mark>`,
    )
    .join(" ");
}

function escapeHtml(text) {
  return String(text).replace(
    /[&<>"']/g,
    (char) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#039;",
      })[char],
  );
}

async function analyzeSentence(text) {
  try {
    const res = await fetch("/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: text.trim() }),
    });
    if (!res.ok) return null;
    const correction = await res.json();
    if (correction && correction.corrected) {
      return {
        original: text.trim(),
        corrected: correction.corrected,
        explanation: correction.explanation,
        type: correction.type || "Improvement",
        time: now(),
      };
    }
  } catch (err) {
    console.error("Analysis failed:", err);
  }
  return null;
}

async function addSentence(text) {
  if (!text.trim()) return;
  const message = {
    speaker: state.userName,
    initials: state.userName.slice(0, 2).toUpperCase(),
    color: "coral",
    time: now(),
    text: text.trim(),
    you: true,
  };
  state.messages.push(message);
  renderAll();
  audioRoom?.send({
    type: "chat",
    message: { ...message, you: false },
  });

  const correction = await analyzeSentence(text);
  if (correction) {
    state.corrections.push(correction);
    state.messages.push({
      speaker: "SpeakBetter correction",
      initials: "✓",
      color: "mint",
      time: correction.time,
      text: correction.corrected,
      corrected: true,
    });
    toast("Your coach found a small improvement");
    audioRoom?.send({
      type: "correction",
      correction,
    });
    const score = Math.max(
      72,
      90 - state.corrections.length * 2 + Math.min(state.messages.length, 8),
    );
    $("#liveScore").textContent = score;
    renderAll();
  }
}

function renderAll() {
  renderTranscript();
  renderFeedback();
  renderCoach();
  updateReport();
}

function enterRoom() {
  closeDialogs();
  $("#landingView").classList.add("hidden");
  $("#roomView").classList.remove("hidden");
  $(".site-header").classList.add("hidden");
  state.inRoom = true;
  state.startTime = Date.now();
  state.timer = setInterval(updateTimer, 1000);
  state.userName = (
    $("#joinName").value ||
    $("#createName").value ||
    "You"
  ).trim();
  state.roomCode = ($("#roomCode").value || state.roomCode)
    .trim()
    .toUpperCase();
  renderAll();
  audioRoom = new WebRTCRoom(state.roomCode);
  audioRoom.join();
  startSpeechRecognition();
  toast("You joined Morning conversation");
}

function leaveRoom() {
  stopSpeechRecognition();
  audioRoom?.leave();
  clearInterval(state.timer);
  updateReport();
  openDialog("#reportDialog");
}

function goHome() {
  stopSpeechRecognition();
  audioRoom?.leave();
  clearInterval(state.timer);
  state.inRoom = false;
  $("#roomView").classList.add("hidden");
  $("#landingView").classList.remove("hidden");
  $(".site-header").classList.remove("hidden");
}

function updateTimer() {
  const seconds = Math.floor((Date.now() - state.startTime) / 1000);
  const formatted = `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
  $("#roomTimer").textContent = formatted;
}

function updateReport() {
  $("#reportTime").textContent = $("#roomTimer").textContent || "00:00";
  $("#reportSentences").textContent = state.messages.filter(
    (m) => m.you,
  ).length;
  $("#reportCorrections").textContent = state.corrections.length;
}

let recognition;
function startSpeechRecognition() {
  const SpeechRecognition =
    window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    state.micOn = false;
    updateMicButton();
    toast(
      "Live transcription works in Chrome or Edge. The room demo is ready.",
    );
    return;
  }
  if (!recognition) {
    recognition = new SpeechRecognition();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = "en-IN";
    recognition.onresult = (event) => {
      let interim = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const transcript = event.results[i][0].transcript;
        if (event.results[i].isFinal) addSentence(transcript);
        else interim += transcript;
      }
      $("#interimText").textContent = interim;
      $("#interimBubble").classList.toggle("hidden", !interim);
    };
    recognition.onerror = (event) => {
      if (event.error === "not-allowed")
        toast(
          "Microphone access was not enabled. You can still explore the demo.",
        );
    };
    recognition.onend = () => {
      state.listening = false;
      if (state.micOn && state.inRoom)
        setTimeout(() => {
          try {
            recognition.start();
            state.listening = true;
          } catch (_) {}
        }, 300);
    };
  }
  state.micOn = true;
  updateMicButton();
  try {
    recognition.start();
    state.listening = true;
  } catch (_) {}
}

function stopSpeechRecognition() {
  state.micOn = false;
  state.listening = false;
  if (recognition)
    try {
      recognition.stop();
    } catch (_) {}
  audioRoom?.setMuted(true);
  updateMicButton();
}

function updateMicButton() {
  const button = $("#micBtn");
  if (!button) return;
  button.classList.toggle("mic-on", state.micOn);
  if (state.micOn) audioRoom?.setMuted(false);
  $("#micHint").textContent = state.micOn
    ? "Microphone is on"
    : "Microphone is muted";
}

function download(filename, content, type = "text/plain") {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

$$("[data-action='create']").forEach((button) =>
  button.addEventListener("click", () => {
    closeDialogs();
    openDialog("#createDialog");
  }),
);
$$("[data-action='join']").forEach((button) =>
  button.addEventListener("click", () => openDialog("#joinDialog")),
);
$$("[data-close]").forEach((button) =>
  button.addEventListener("click", () => $("#" + button.dataset.close).close()),
);
$("#signInBtn").addEventListener("click", () => openDialog("#authDialog"));
$("#enterRoomConfirm").addEventListener("click", enterRoom);
$("#joinRoomConfirm").addEventListener("click", () => {
  if (!$("#roomCode").value.trim()) return toast("Add a room code first");
  enterRoom();
});
$("#copyCode").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(state.roomCode);
    toast("Room code copied");
  } catch (_) {
    toast(`Room code: ${state.roomCode}`);
  }
});
$("#inviteBtn").addEventListener("click", async () => {
  if (location.protocol === "file:")
    return toast("Publish the app first to create a link friends can open");
  const link = `${location.origin}${location.pathname}?room=${encodeURIComponent(state.roomCode)}`;
  try {
    await navigator.clipboard.writeText(link);
    toast("Invite link copied - send it to your friends");
  } catch (_) {
    toast(link);
  }
});
$("#transcriptPane").addEventListener("scroll", (event) => {
  const pane = event.currentTarget;
  const awayFromBottom =
    pane.scrollHeight - pane.scrollTop - pane.clientHeight > 80;
  pane.dataset.keepPosition = awayFromBottom ? "true" : "false";
  $("#jumpLatestBtn").classList.toggle("hidden", !awayFromBottom);
});
$("#jumpLatestBtn").addEventListener("click", () => {
  const pane = $("#transcriptPane");
  pane.dataset.keepPosition = "false";
  pane.scrollTo({ top: pane.scrollHeight, behavior: "smooth" });
  $("#jumpLatestBtn").classList.add("hidden");
});
$("#endSessionBtn").addEventListener("click", leaveRoom);
$("#roomHome").addEventListener("click", (event) => {
  event.preventDefault();
  goHome();
});
$("#micBtn").addEventListener("click", () =>
  state.micOn ? stopSpeechRecognition() : startSpeechRecognition(),
);
$("#handBtn").addEventListener("click", (event) => {
  event.currentTarget.classList.toggle("active");
  toast(
    event.currentTarget.classList.contains("active")
      ? "Hand raised"
      : "Hand lowered",
  );
});
$("#coachToggle").addEventListener("click", (event) => {
  $(".coach-panel").classList.toggle("hidden");
  event.currentTarget.classList.toggle("active");
});
$("#closeCoach").addEventListener("click", () =>
  $(".coach-panel").classList.add("hidden"),
);
$("#dashboardBtn").addEventListener("click", () =>
  openDialog("#dashboardDialog"),
);
$("#newTopicBtn").addEventListener("click", (event) => {
  const topics = [
    "A place that changed you",
    "A small risk that paid off",
    "The best advice you received",
    "A tradition you want to keep",
    "Something you recently learned",
  ];
  const current = topics.indexOf(
    event.currentTarget.previousElementSibling.textContent,
  );
  event.currentTarget.previousElementSibling.textContent =
    topics[(current + 1) % topics.length];
});
$$("[data-room-tab]").forEach((button) =>
  button.addEventListener("click", () => {
    $$("[data-room-tab]").forEach((b) => b.classList.remove("active"));
    button.classList.add("active");
    $("#transcriptPane").classList.toggle(
      "hidden",
      button.dataset.roomTab !== "transcript",
    );
    $("#feedbackPane").classList.toggle(
      "hidden",
      button.dataset.roomTab !== "feedback",
    );
  }),
);
$("#themeToggle").addEventListener("click", () => {
  document.body.classList.toggle("dark");
  localStorage.setItem(
    "speakbetter-theme",
    document.body.classList.contains("dark") ? "dark" : "light",
  );
});
$("#downloadTranscript").addEventListener("click", () =>
  download(
    "speakbetter-transcript.txt",
    state.messages.map((m) => `[${m.time}] ${m.speaker}: ${m.text}`).join("\n"),
  ),
);
$("#downloadCsv").addEventListener("click", () =>
  download(
    "speakbetter-corrections.csv",
    "Time,Type,Original,Corrected,Explanation\n" +
      state.corrections
        .map((c) =>
          [c.time, c.type, c.original, c.corrected, c.explanation]
            .map((v) => `"${String(v).replace(/"/g, '""')}"`)
            .join(","),
        )
        .join("\n"),
    "text/csv",
  ),
);
$("#printReport").addEventListener("click", () => window.print());
if (localStorage.getItem("speakbetter-theme") === "dark")
  document.body.classList.add("dark");
if (new URLSearchParams(location.search).has("room")) {
  $("#roomCode").value = state.roomCode;
  setTimeout(() => openDialog("#joinDialog"), 150);
}
renderAll();
