export class RoomSignalChannel {
  constructor(roomCode, clientId, handler) {
    this.roomCode = roomCode;
    this.clientId = clientId;
    this.local =
      typeof window !== 'undefined' && location.protocol === "file:"
        ? new BroadcastChannel(`speakbetter-${roomCode}`)
        : null;
    this.events =
      typeof window !== 'undefined' && location.protocol !== "file:"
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

export class WebRTCRoom {
  constructor(roomCode, userName, onMessage, onPeersChange) {
    this.roomCode = roomCode;
    this.userName = (userName || "Guest").trim() || "Guest";
    this.id = (typeof crypto !== 'undefined' && crypto.randomUUID)
      ? crypto.randomUUID()
      : Math.random().toString(36).slice(2);
    this.peers = new Map();
    this.peerProfiles = new Map();
    this.dataChannels = new Map();
    this.channel = null;
    this.stream = null;
    this.onMessage = onMessage;
    this.onPeersChange = onPeersChange;
  }

  async join() {
    this.channel = new RoomSignalChannel(this.roomCode, this.id, (event) =>
      this.handleSignal(event.data),
    );
    this.channel.postMessage(this.withIdentity({ type: "join", from: this.id }));
    window.setTimeout(() => this.announcePresence(), 500);
    window.setTimeout(() => this.announcePresence(), 1500);
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection)
      return;
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: { 
          echoCancellation: true, 
          noiseSuppression: true,
          autoGainControl: true
        },
        video: false,
      });
    } catch (_) {
      console.warn("Microphone access was not enabled.");
    }
  }

  getInitials(name) {
    return (name || "Guest")
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0])
      .join("")
      .toUpperCase() || "G";
  }

  withIdentity(message) {
    return {
      ...message,
      name: this.userName,
      initials: this.getInitials(this.userName),
    };
  }

  announcePresence(to = null) {
    const profileMessage = this.withIdentity({
      type: "peer-info",
      from: this.id,
      ...(to ? { to } : {}),
    });

    this.channel?.postMessage(profileMessage);
    const data = JSON.stringify(profileMessage);
    this.dataChannels.forEach((dc) => {
      if (dc.readyState === "open") dc.send(data);
    });
  }

  rememberPeer(message) {
    if (!message?.from || message.from === this.id) return;

    const chatSpeaker =
      message.type === "chat" && typeof message.message?.speaker === "string"
        ? message.message.speaker
        : "";
    const name = (message.name || message.profile?.name || chatSpeaker || "").trim();
    if (!name) return;

    const previous = this.peerProfiles.get(message.from);
    const nextProfile = {
      id: message.from,
      name,
      initials: message.initials || this.getInitials(name),
    };

    if (!previous || previous.name !== nextProfile.name || previous.initials !== nextProfile.initials) {
      this.peerProfiles.set(message.from, nextProfile);
      this.emitPeers();
    }
  }

  emitPeers() {
    if (!this.onPeersChange) return;
    this.onPeersChange(
      Array.from(this.peers.keys()).map((id) => {
        const profile = this.peerProfiles.get(id);
        const name = profile?.name || "Joining...";
        return {
          id,
          name,
          initials: profile?.initials || "...",
        };
      }),
    );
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
        
        let container = document.getElementById("remoteAudio");
        if (container) container.appendChild(audio);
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
    
    this.emitPeers();
    return peer;
  }

  setupDataChannel(peerId, dc) {
    this.dataChannels.set(peerId, dc);
    const announce = () => {
      if (dc.readyState === "open") {
        dc.send(JSON.stringify(this.withIdentity({ type: "peer-info", from: this.id })));
      }
    };
    dc.onopen = announce;
    announce();
    dc.onmessage = (event) => {
      try {
        const message = JSON.parse(event.data);
        this.handleDataMessage(message);
      } catch (_) {}
    };
    dc.onclose = () => {
       this.dataChannels.delete(peerId);
    };
  }

  handleDataMessage(message) {
    this.rememberPeer(message);
    if (message.type === "peer-info") return;
    if (this.onMessage) this.onMessage(message);
  }

  async handleSignal(message) {
    if (
      !message ||
      message.from === this.id ||
      (message.to && message.to !== this.id)
    )
      return;
    this.rememberPeer(message);
    if (message.type === "peer-info") {
      this.emitPeers();
      return;
    }
    if (message.type === "leave") {
      this.peers.get(message.from)?.close();
      this.peers.delete(message.from);
      this.peerProfiles.delete(message.from);
      this.dataChannels.get(message.from)?.close();
      this.dataChannels.delete(message.from);
      const audio = document.getElementById(`audio-${message.from}`);
      if (audio) audio.remove();
      this.emitPeers();
      return;
    }
    if (message.type === "join") {
      await this.createPeer(message.from, true);
      this.announcePresence(message.from);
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
      this.channel?.postMessage(this.withIdentity({ ...message, from: this.id }));
    } else {
      const data = JSON.stringify(this.withIdentity({ ...message, from: this.id }));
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
    this.channel?.postMessage(this.withIdentity({ type: "leave", from: this.id }));
    this.peers.forEach((peer) => peer.close());
    this.peers.clear();
    this.peerProfiles.clear();
    this.dataChannels.forEach((dc) => dc.close());
    this.dataChannels.clear();
    this.stream?.getTracks().forEach((track) => track.stop());
    this.channel?.close();
    this.emitPeers();
    const audioContainer = document.getElementById("remoteAudio");
    if (audioContainer) audioContainer.innerHTML = "";
  }
}
