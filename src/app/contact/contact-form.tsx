"use client";

import { useState } from "react";
import { toast } from "sonner";
import {
  PaperPlaneTilt,
  WarningCircle,
  CaretDown,
} from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";

export function ContactForm() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [topic, setTopic] = useState("General Question");
  const [message, setMessage] = useState("");
  const [audioFormat, setAudioFormat] = useState("");
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2 || message.trim().length < 10) {
      toast.error("Please enter a name of at least 2 characters and a message of at least 10 characters.");
      return;
    }

    const subject = encodeURIComponent(`[Audify] ${topic}`);
    const body = encodeURIComponent(
      `Name: ${name.trim()}\nEmail: ${email.trim()}\n${audioFormat.trim() ? `Audio format / browser: ${audioFormat.trim()}\n` : ""}\n${message.trim()}`,
    );
    window.location.href = `mailto:support@nyxen.in?subject=${subject}&body=${body}`;
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="surface-card rounded-2xl border border-line bg-surface p-6 sm:p-8 space-y-5 shadow-xs"
    >
      <div className="border-b border-line pb-3.5">
        <h2 className="text-base font-bold text-fg tracking-tight">
          Send a Direct Message
        </h2>
        <p className="text-xs text-muted mt-0.5">
          Your email app will open with your message ready to review and send.
        </p>
      </div>

      <div className="grid gap-4.5 sm:grid-cols-2">
        {/* Name */}
        <div>
          <label htmlFor="contact-name" className="block text-xs font-semibold text-fg mb-1">
            Your Name <span className="text-primary font-bold" aria-hidden="true">*</span>
          </label>
          <input
            id="contact-name"
            type="text"
            required
            aria-required="true"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Alex Vance"
            className="h-9 w-full rounded-xl border border-line bg-canvas px-3 text-xs text-fg placeholder:text-muted focus:border-primary focus:bg-surface focus:outline-none focus:ring-1 focus:ring-primary transition-colors disabled:opacity-60"
          />
        </div>

        {/* Email */}
        <div>
          <label htmlFor="contact-email" className="block text-xs font-semibold text-fg mb-1">
            Email Address <span className="text-primary font-bold" aria-hidden="true">*</span>
          </label>
          <input
            id="contact-email"
            type="email"
            required
            aria-required="true"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="alex@studio.audio"
            className="h-9 w-full rounded-xl border border-line bg-canvas px-3 text-xs text-fg placeholder:text-muted focus:border-primary focus:bg-surface focus:outline-none focus:ring-1 focus:ring-primary transition-colors disabled:opacity-60"
          />
        </div>

          {/* Reason for Contact — custom-styled dropdown */}
          <div>
            <label htmlFor="contact-topic" className="block text-xs font-semibold text-fg mb-1">
              Reason for Contact <span className="text-primary font-bold" aria-hidden="true">*</span>
            </label>
            <div className="relative">
              <select
                id="contact-topic"
                required
                aria-required="true"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                    className="h-9 w-full appearance-none rounded-xl border border-line bg-canvas pl-3 pr-9 text-xs text-fg cursor-pointer focus:border-primary focus:bg-surface focus:outline-none focus:ring-1 focus:ring-primary transition-colors disabled:opacity-60 hover:border-line-strong"
              >
                <option value="General Question">General Question</option>
                <option value="Technical Support">Technical Support (DSP / Browser)</option>
                <option value="Feedback">Feedback &amp; Sound Suggestions</option>
                <option value="Partnership">Partnership &amp; Music Collaboration</option>
                <option value="Bug Report / Issue">Bug Report / DSP Glitch</option>
                <option value="New Preset Request">New Preset Request</option>
              </select>
              <CaretDown
                size={12}
                weight="bold"
                aria-hidden="true"
                className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted"
              />
            </div>
          </div>

        {/* Optional Environment / Audio Details */}
        <div>
          <label htmlFor="contact-format" className="block text-xs font-semibold text-fg mb-1">
            Audio Format / Browser <span className="text-muted font-normal text-[11px]">(Optional)</span>
          </label>
          <input
            id="contact-format"
            type="text"
            value={audioFormat}
            onChange={(e) => setAudioFormat(e.target.value)}
            placeholder="e.g. Chrome / macOS / WAV 24-bit"
            className="h-9 w-full rounded-xl border border-line bg-canvas px-3 text-xs text-fg placeholder:text-muted focus:border-primary focus:bg-surface focus:outline-none focus:ring-1 focus:ring-primary transition-colors disabled:opacity-60"
          />
        </div>

        {/* Message */}
        <div className="sm:col-span-2">
          <label htmlFor="contact-message" className="block text-xs font-semibold text-fg mb-1">
            Message <span className="text-primary font-bold" aria-hidden="true">*</span>
          </label>
          <textarea
            id="contact-message"
            required
            aria-required="true"
            rows={5}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Describe your inquiry, the sound you are trying to sculpt, or any issue you encountered..."
            className="w-full rounded-xl border border-line bg-canvas p-3 text-xs text-fg placeholder:text-muted focus:border-primary focus:bg-surface focus:outline-none focus:ring-1 focus:ring-primary transition-colors leading-relaxed disabled:opacity-60"
          />
        </div>
      </div>

      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-line pt-4">
        <p className="flex items-center gap-1.5 text-[11px] text-muted">
          <WarningCircle size={13} className="shrink-0 text-faint" />
          <span>Your email app must be configured to send the message.</span>
        </p>

        <Button
          type="submit"
          className="w-full sm:w-auto h-9 text-xs px-4"
        >
          <span>Open Email App</span>
          <PaperPlaneTilt size={13} weight="bold" />
        </Button>
      </div>
    </form>
  );
}
