"use client";

import { useState, type FormEvent } from "react";
import { Send } from "lucide-react";
import { Button } from "@/components/ui/atoms/button";
import { Input } from "@/components/ui/atoms/input";
import { Label } from "@/components/ui/atoms/label";
import { sendTestEmail } from "@/lib/system-settings";

interface TestEmailProps {
  /** The test uses the saved settings, so it waits until edits are saved. */
  unsaved: boolean;
}

/** Sends a test email and keeps the result, which may be a long server message, on the page. */
export function TestEmail({ unsaved }: TestEmailProps) {
  const [to, setTo] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setIsSending(true);
    setResult(null);
    try {
      await sendTestEmail(to);
      setResult({ ok: true, message: `The mail server accepted the test email to ${to}.` });
    } catch (error) {
      setResult({
        ok: false,
        message: error instanceof Error ? error.message : "The test email could not be sent",
      });
    } finally {
      setIsSending(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="border-t border-gray-200 pt-4">
      <Label htmlFor="testEmailTo">Send a test email to</Label>
      <div className="flex gap-3">
        <div className="flex-1">
          <Input
            id="testEmailTo"
            type="email"
            required
            value={to}
            onChange={(e) => setTo(e.target.value)}
            placeholder="you@example.com"
          />
        </div>
        <Button
          type="submit"
          variant="secondary"
          disabled={unsaved || isSending || !to}
          leftIcon={<Send size={16} />}
        >
          {isSending ? "Sending…" : "Send Test"}
        </Button>
      </div>
      {unsaved ? (
        <p className="mt-1.5 text-sm text-console-muted">Save your changes before testing.</p>
      ) : (
        result && (
          <p
            role={result.ok ? "status" : "alert"}
            className={`mt-1.5 text-sm break-words ${result.ok ? "text-success-600" : "text-error-600"}`}
          >
            {result.message}
          </p>
        )
      )}
    </form>
  );
}
