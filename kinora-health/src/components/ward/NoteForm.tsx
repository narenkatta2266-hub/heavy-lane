"use client";

import { useActionState, useRef, useState } from "react";
import { addNote, type ActionResult } from "@/app/actions/ward";

type SR = { start: () => void; stop: () => void; onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; onend: () => void; lang: string; continuous: boolean; interimResults: boolean };

export function NoteForm({ encounterId, role, kinds }: { encounterId: string; role: string; kinds: string[] }) {
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(addNote, null);
  const [listening, setListening] = useState(false);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const recRef = useRef<SR | null>(null);

  function dictate() {
    const W = window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR };
    const Ctor = W.SpeechRecognition ?? W.webkitSpeechRecognition;
    if (!Ctor) {
      alert("Voice notes need Chrome or Edge on this device.");
      return;
    }
    if (listening) {
      recRef.current?.stop();
      return;
    }
    const rec = new Ctor();
    rec.lang = "en-IN";
    rec.continuous = true;
    rec.interimResults = false;
    rec.onresult = (e) => {
      const last = e.results[e.results.length - 1][0].transcript;
      if (textRef.current) textRef.current.value = `${textRef.current.value} ${last}`.trim();
    };
    rec.onend = () => setListening(false);
    recRef.current = rec;
    rec.start();
    setListening(true);
  }

  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="encounterId" value={encounterId} />
      <div className="flex flex-wrap gap-2">
        {kinds.map((k, i) => (
          <label key={k} className="inline-flex items-center gap-1 rounded-full border border-line px-3 py-1 text-sm">
            <input type="radio" name="kind" value={k} defaultChecked={i === 0} className="min-h-0" /> {k.charAt(0) + k.slice(1).toLowerCase()}
          </label>
        ))}
      </div>
      <label className="block">
        <span className="label">Clinical note (staff only)</span>
        <textarea ref={textRef} name="text" rows={3} className="field" placeholder={role === "DOCTOR" ? "Assessment and plan…" : "Observations, care given, concerns…"} />
      </label>
      <button type="button" onClick={dictate} className={`btn ${listening ? "btn-accent" : "btn-ghost"} text-sm`} aria-pressed={listening}>
        🎙 {listening ? "Listening… tap to stop" : "Dictate"}
      </button>
      <label className="block">
        <span className="label">Message for family (optional, plain words — they will see this)</span>
        <input name="familyText" className="field" placeholder="e.g. He ate breakfast and walked to the window." maxLength={500} />
      </label>
      <div className="flex items-center gap-3">
        <button className="btn btn-primary" disabled={pending}>Save note</button>
        {state && <span className={`text-sm font-semibold ${state.ok ? "text-ok" : "text-bad"}`} role="status">{state.ok ? `✓ ${state.message}` : state.error}</span>}
      </div>
    </form>
  );
}
