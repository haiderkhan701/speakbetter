import { useState, useRef, useEffect } from 'react';

const now = () => new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

export function useSpeech(inRoom, userName, webrtc, setMessages, setCorrections, toast, grammarRules) {
  const [micOn, setMicOn] = useState(false);
  const [interimText, setInterimText] = useState("");
  const recognitionRef = useRef(null);

  const analyzeSentence = (text) => {
    let corrected = text.trim();
    const matches = [];
    grammarRules.forEach(rule => {
      rule.pattern.lastIndex = 0;
      if (rule.pattern.test(corrected)) {
        rule.pattern.lastIndex = 0;
        corrected = corrected.replace(rule.pattern, rule.replacement);
        matches.push(rule);
      }
    });
    if (corrected && !/[.!?]$/.test(corrected)) corrected += ".";
    corrected = corrected.charAt(0).toUpperCase() + corrected.slice(1);
    
    return matches.length ? {
      original: text.trim(),
      corrected,
      explanation: matches.map(m => m.explanation).join(" "),
      type: matches[0].type,
      time: now()
    } : null;
  };

  const addSentence = (text) => {
    if (!text.trim()) return;
    const message = { speaker: userName, initials: userName.slice(0, 2).toUpperCase(), color: "coral", time: now(), text: text.trim(), you: true };
    
    setMessages(prev => [...prev, message]);
    
    const correction = analyzeSentence(text);
    if (correction) {
      setCorrections(prev => [...prev, correction]);
      setMessages(prev => [...prev, { speaker: "SpeakBetter correction", initials: "✓", color: "mint", time: correction.time, text: correction.corrected, corrected: true }]);
      toast("Your coach found a small improvement");
    }
    
    webrtc.send({ type: "chat", message: { ...message, you: false }, correction });
  };

  const startSpeechRecognition = () => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setMicOn(false);
      webrtc.setMuted(true);
      toast("Live transcription works in Chrome or Edge. The room demo is ready.");
      return;
    }
    
    if (!recognitionRef.current) {
      recognitionRef.current = new SpeechRecognition();
      recognitionRef.current.continuous = true;
      recognitionRef.current.interimResults = true;
      recognitionRef.current.lang = "en-US";
      
      recognitionRef.current.onresult = event => {
        let interim = "";
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const transcript = event.results[i][0].transcript;
          if (event.results[i].isFinal) addSentence(transcript);
          else interim += transcript;
        }
        setInterimText(interim);
      };
      
      recognitionRef.current.onerror = event => {
        if (event.error === "not-allowed") toast("Microphone access was not enabled. You can still explore the demo.");
      };
      
      recognitionRef.current.onend = () => {
        if (micOn && inRoom) {
          setTimeout(() => {
            try { recognitionRef.current.start(); } catch (_) {}
          }, 300);
        }
      };
    }
    
    setMicOn(true);
    webrtc.setMuted(false);
    try { recognitionRef.current.start(); } catch (_) {}
  };

  const stopSpeechRecognition = () => {
    setMicOn(false);
    webrtc.setMuted(true);
    if (recognitionRef.current) {
      try { recognitionRef.current.stop(); } catch (_) {}
    }
  };

  useEffect(() => {
    if (!inRoom) stopSpeechRecognition();
  }, [inRoom]);

  useEffect(() => {
    if (micOn && !inRoom) {
      stopSpeechRecognition();
    }
  }, [micOn, inRoom]);

  return {
    micOn,
    interimText,
    startSpeechRecognition,
    stopSpeechRecognition
  };
}
