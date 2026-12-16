"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

const noop = () => () => {};

/** Reads text aloud with the device's own voices (works offline on most phones). */
export function ReadAloud({ text, lang, label, stopLabel }: { text: string; lang: string; label: string; stopLabel: string }) {
  const [speaking, setSpeaking] = useState(false);
  const supported = useSyncExternalStore(noop, () => "speechSynthesis" in window, () => false);
  useEffect(() => {
    return () => {
      if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    };
  }, []);
  if (!supported) return null;
  return (
    <button
      className="btn btn-accent text-base"
      aria-pressed={speaking}
      onClick={() => {
        const s = window.speechSynthesis;
        if (speaking) {
          s.cancel();
          setSpeaking(false);
          return;
        }
        const u = new SpeechSynthesisUtterance(text);
        u.lang = lang;
        const voice = s.getVoices().find((v) => v.lang.toLowerCase().startsWith(lang.slice(0, 2).toLowerCase()));
        if (voice) u.voice = voice;
        u.rate = 0.92;
        u.onend = () => setSpeaking(false);
        s.cancel();
        s.speak(u);
        setSpeaking(true);
      }}
    >
      {speaking ? `■ ${stopLabel}` : `🔊 ${label}`}
    </button>
  );
}
