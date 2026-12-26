import { useState } from "react";
import { HandIcon } from "../icons";
import { SendButton } from "./SendButton";

/** Sends a high-five. If the request fails, the button goes back to "High-five". */
export function HighFiveButton({ sent, onSend, label, stacked = false }: { sent: boolean; onSend: () => Promise<unknown>; label: string; stacked?: boolean }) {
  const [pending, setPending] = useState(false);

  async function send() {
    setPending(true);
    await onSend();
    setPending(false);
  }

  return <SendButton icon={HandIcon} text="High-five" done={sent || pending} label={sent ? `${label} – sent` : label} look={stacked ? "stacked" : "chip"} onClick={() => void send()} />;
}
