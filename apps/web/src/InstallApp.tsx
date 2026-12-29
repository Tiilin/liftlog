import { useState } from "react";
import { promptInstall, useCanInstall } from "./install";
import { Button, Card } from "./ui";

/** Settings card that installs Crosscut on Android; hidden when the browser offers no install (iPhone, already installed). */
export function InstallApp() {
  const canInstall = useCanInstall();
  const [message, setMessage] = useState<string | null>(null);
  if (!canInstall && !message) return null;
  return (
    <Card className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold">Install app</h2>
      <p className="text-sm text-muted">Open Crosscut from your home screen, full screen and offline, like any other app.</p>
      {canInstall && (
        <Button
          onClick={async () => {
            const outcome = await promptInstall();
            setMessage(outcome === "accepted" ? "Crosscut is on your home screen." : null);
          }}
        >
          Install Crosscut
        </Button>
      )}
      {message && <p role="status" className="text-sm text-muted">{message}</p>}
    </Card>
  );
}
