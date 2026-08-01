import { useEffect, useRef } from 'react';

export function useWebRTC(inRoom, roomCode, userName, setMessages, setCorrections, toast) {
  const audioContainerRef = useRef(null);
  const peersRef = useRef(new Map());
  const streamRef = useRef(null);
  const idRef = useRef(typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2));
  const channelRef = useRef(null);
  const eventsRef = useRef(null);
  const queueRef = useRef([]);

  const send = (message) => {
    const payload = { ...message, from: idRef.current };
    if (eventsRef.current?.readyState !== EventSource.OPEN) {
      queueRef.current.push(payload);
      return;
    }
    fetch("/api/signal", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ room: roomCode, ...payload })
    }).catch(() => {});
  };

  const createPeer = async (peerId, initiator) => {
    if (peersRef.current.has(peerId)) return peersRef.current.get(peerId);
    
    const peer = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.l.google.com:19302" }] });
    peersRef.current.set(peerId, peer);
    
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => peer.addTrack(track, streamRef.current));
    }
    
    peer.onicecandidate = event => {
      if (event.candidate) send({ type: "ice", to: peerId, candidate: event.candidate });
    };
    
    peer.ontrack = event => {
      let audio = document.getElementById(`audio-${peerId}`);
      if (!audio) {
        audio = document.createElement("audio");
        audio.id = `audio-${peerId}`;
        audio.autoplay = true;
        if (audioContainerRef.current) audioContainerRef.current.appendChild(audio);
      }
      audio.srcObject = event.streams[0];
    };
    
    if (initiator) {
      await peer.setLocalDescription(await peer.createOffer());
      send({ type: "offer", to: peerId, description: peer.localDescription });
    }
    
    return peer;
  };

  const handleSignal = async (message) => {
    if (!message || message.from === idRef.current || (message.to && message.to !== idRef.current)) return;
    
    if (message.type === "chat" && message.message) {
      setMessages(prev => [...prev, message.message]);
      if (message.correction) {
        setCorrections(prev => [...prev, message.correction]);
        setMessages(prev => [...prev, { speaker: "SpeakBetter correction", initials: "OK", color: "mint", time: message.correction.time, text: message.correction.corrected, corrected: true }]);
      }
      return;
    }
    
    if (message.type === "join") {
      await createPeer(message.from, true);
      return;
    }
    
    const peer = await createPeer(message.from, false);
    if (message.type === "offer") {
      await peer.setRemoteDescription(message.description);
      await peer.setLocalDescription(await peer.createAnswer());
      send({ type: "answer", to: message.from, description: peer.localDescription });
    } else if (message.type === "answer") {
      await peer.setRemoteDescription(message.description);
    } else if (message.type === "ice" && message.candidate) {
      try { await peer.addIceCandidate(message.candidate); } catch (_) {}
    }
  };

  useEffect(() => {
    if (!inRoom) return;
    let active = true;

    const connect = async () => {
      try {
        if (navigator.mediaDevices?.getUserMedia) {
          streamRef.current = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: false });
        }
      } catch (_) {
        toast("Microphone access was not enabled. You can still explore the room.");
      }

      if (!active) return;

      eventsRef.current = new EventSource(`/api/events?room=${encodeURIComponent(roomCode)}&id=${encodeURIComponent(idRef.current)}`);
      eventsRef.current.onmessage = event => {
        try {
          const data = JSON.parse(event.data);
          handleSignal(data);
        } catch (_) {}
      };
      
      eventsRef.current.onopen = () => {
        send({ type: "join" });
        queueRef.current.splice(0).forEach(msg => send(msg));
      };
    };

    connect();

    return () => {
      active = false;
      peersRef.current.forEach(peer => peer.close());
      peersRef.current.clear();
      if (streamRef.current) streamRef.current.getTracks().forEach(track => track.stop());
      if (eventsRef.current) eventsRef.current.close();
    };
  }, [inRoom, roomCode]);

  const setMuted = (muted) => {
    if (streamRef.current) {
      streamRef.current.getAudioTracks().forEach(track => { track.enabled = !muted; });
    }
  };

  return {
    send,
    setMuted,
    audioContainerRef,
    leave: () => {
      peersRef.current.forEach(peer => peer.close());
      peersRef.current.clear();
      if (streamRef.current) streamRef.current.getTracks().forEach(track => track.stop());
      if (eventsRef.current) eventsRef.current.close();
    }
  };
}
