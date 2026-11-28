"use client";

import { useId, useState, useTransition } from "react";
import { ChatsCircle, LockSimple, PaperPlaneRight, Sparkle } from "@phosphor-icons/react/ssr";
import { renderTemplate, type TemplateVars } from "@/lib/messages/placeholders";
import { AttachmentInput, type AttachmentValue } from "@/components/AttachmentInput";
import { Select } from "@/components/Select";
import { useLiveThread } from "@/components/live/Live";

export interface ComposerTemplate {
  id: string;
  title: string;
  body: string;
}

export interface ComposerSendInput {
  body: string;
  internal: boolean;
  extra: string;
  attachments: AttachmentValue;
}

/**
 * Antwort-Editor fürs Team: Bausteine mit Platzhaltern, optional interne Notiz,
 * optional KI-Entwurf (nur Vorschlag – gesendet wird erst per Klick).
 */
export function Composer({
  templates,
  vars,
  onSend,
  allowInternal = true,
  extraOptions,
  extraLabel,
  aiDraft,
  sendLabel = "Senden",
  placeholder = "Antwort an den Spieler …",
  hint,
}: {
  templates: ComposerTemplate[];
  vars: TemplateVars;
  onSend: (i: ComposerSendInput) => Promise<{ ok: boolean; error?: string }>;
  allowInternal?: boolean;
  extraOptions?: { value: string; label: string }[];
  extraLabel?: string;
  aiDraft?: (() => Promise<{ ok: true; text: string; note?: string } | { ok: false; error: string }>) | null;
  sendLabel?: string;
  placeholder?: string;
  hint?: string;
}) {
  const [body, setBody] = useState("");
  const [internal, setInternal] = useState(false);
  const [extra, setExtra] = useState(extraOptions?.[0]?.value ?? "");
  const [att, setAtt] = useState<AttachmentValue>({ attachmentIds: [], links: [] });
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [aiPending, startAi] = useTransition();
  const uid = useId();
  const missing = renderTemplate(body, vars).missing;
  const live = useLiveThread();

  const insert = (t: ComposerTemplate) => {
    const { text } = renderTemplate(t.body, vars);
    // Immer nur EIN Baustein: ein neuer ersetzt den bisherigen Text komplett
    setBody(text);
  };

  return (
    <section className={`nv-card p-5 ${internal ? "!border-[color:var(--tone-warn)]" : ""}`} aria-label="Antwort schreiben">
      <div className="flex flex-wrap gap-2 items-center">
        {templates.length > 0 && (
          <div className="flex items-center gap-2 text-sm">
            <ChatsCircle size={16} className="text-muted" aria-hidden />
            <Select
              ariaLabel="Baustein einfügen"
              size="sm"
              className="w-[260px] max-w-full"
              value=""
              placeholder="Baustein einfügen …"
              options={templates.map((t) => ({ value: t.id, label: t.title }))}
              onChange={(id) => {
                const t = templates.find((x) => x.id === id);
                if (t) insert(t);
              }}
            />
          </div>
        )}
        {aiDraft && (
          <button
            type="button"
            className="nv-btn nv-btn-ghost nv-btn-sm"
            disabled={aiPending}
            onClick={() =>
              startAi(async () => {
                setError(null);
                const r = await aiDraft();
                if (!r.ok) return setError(r.error);
                setBody(r.text);
                setNote(r.note ?? "KI-Entwurf eingefügt – bitte prüfen und anpassen. Gesendet wird erst, wenn du auf Senden klickst.");
              })
            }
          >
            <Sparkle size={16} aria-hidden /> {aiPending ? "Entwurf wird geschrieben …" : "KI-Entwurf"}
          </button>
        )}
        {allowInternal && (
          <label className="flex items-center gap-2 text-sm ml-auto cursor-pointer">
            <input type="checkbox" className="nv-check" checked={internal} onChange={(e) => setInternal(e.target.checked)} />
            <LockSimple size={14} aria-hidden /> Interne Notiz
          </label>
        )}
      </div>
      <label htmlFor="composer-body" className="sr-only">
        Nachricht
      </label>
      <textarea
        id="composer-body"
        className="nv-input min-h-36 mt-3"
        maxLength={4000}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        placeholder={internal ? "Nur fürs Team sichtbar – nie für den Spieler, nie in Discord." : placeholder}
      />
      {note && <p className="nv-help mt-1">{note}</p>}
      {missing.length > 0 && <p className="nv-help mt-1 text-[color:var(--tone-warn)]">Platzhalter ohne Wert: {missing.map((m) => `{${m}}`).join(", ")}</p>}
      {!internal && (
        <div className="mt-3">
          <AttachmentInput value={att} onChange={setAtt} compact />
        </div>
      )}
      {hint && !internal && <p className="nv-help mt-2">{hint}</p>}
      {error && (
        <p className="nv-error mt-2" role="alert">
          {error}
        </p>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {extraOptions && !internal && (
          <div className="flex items-center gap-2 text-sm">
            <label htmlFor={`${uid}-extra`} className="text-muted">
              {extraLabel}
            </label>
            <Select id={`${uid}-extra`} size="sm" className="w-56 max-w-full" value={extra} onChange={setExtra} options={extraOptions} />
          </div>
        )}
        <button
          type="button"
          className="nv-btn nv-btn-primary nv-btn-sm ml-auto"
          disabled={pending || body.trim().length < 2}
          onClick={async () => {
            // Sofort im Verlauf anzeigen, Feld leeren – bei Fehler kommt der Text zurück
            const text = body;
            const attachments = att;
            const asInternal = internal;
            setError(null);
            setBody("");
            setNote(null);
            setAtt({ attachmentIds: [], links: [] });
            const run = () => onSend({ body: text, internal: asInternal, extra, attachments });
            const r = live
              ? await live.send({ kind: asInternal ? "INTERNAL" : "TEAM", body: text, attachmentCount: asInternal ? 0 : attachments.attachmentIds.length + attachments.links.length }, run)
              : await new Promise<{ ok: boolean; error?: string }>((resolve) => start(async () => resolve(await run())));
            if (!r.ok) {
              setBody(text);
              setAtt(attachments);
              setError(r.error ?? "Fehler");
            }
          }}
        >
          <PaperPlaneRight size={16} aria-hidden /> {internal ? "Notiz speichern" : sendLabel}
        </button>
      </div>
    </section>
  );
}
