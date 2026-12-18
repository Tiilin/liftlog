import { useState, type ChangeEvent } from "react";
import { Avatar } from "../Avatar";
import { removeAvatar, resizeAvatar, uploadAvatar, useOwnAvatarHash } from "../data/avatar";

/**
 * Your own picture on the Profile. Tapping it opens a sheet: *Choose photo* is a file input, which
 * on iPhone offers Photo Library, Take Photo and Choose File (issue #11).
 */
export function ProfileAvatar({ userId, name }: { userId: string; name: string }) {
  const hash = useOwnAvatarHash(userId);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(job: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await job();
      setOpen(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    void run(async () => {
      let image: Blob;
      try {
        image = await resizeAvatar(file);
      } catch {
        throw new Error("Couldn't read that image. Try another photo.");
      }
      await uploadAvatar(userId, image);
    });
  }

  return (
    <>
      <button onClick={() => { setError(null); setOpen(true); }} aria-label="Change profile picture" className="relative shrink-0 rounded-full">
        <Avatar name={name} userId={userId} hash={hash} size="lg" />
      </button>
      {open && (
        <div role="dialog" aria-modal="true" aria-label="Profile picture" className="fixed inset-0 z-30 flex items-end bg-black/60" onClick={() => !busy && setOpen(false)}>
          <div
            className="mx-auto flex w-full max-w-md flex-col gap-2 rounded-t-3xl bg-surface p-5"
            style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 1.25rem)" }}
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-xl font-bold">Profile picture</h2>
            <p className="text-sm text-muted">Friends see it on their Friends page.</p>
            <label className={`mt-2 block w-full cursor-pointer rounded-xl bg-accent py-3 text-center font-semibold text-white ${busy ? "opacity-60" : ""}`}>
              {busy ? "Saving…" : hash ? "Choose new photo" : "Choose photo"}
              <input type="file" accept="image/*" aria-label="Choose photo" className="sr-only" disabled={busy} onChange={onFile} />
            </label>
            {hash && (
              <button onClick={() => void run(() => removeAvatar(userId))} disabled={busy} className="w-full rounded-xl bg-surface-2 py-3 font-semibold text-danger">
                Remove picture
              </button>
            )}
            {error && <p role="alert" className="text-sm text-danger">{error}</p>}
            <button onClick={() => setOpen(false)} disabled={busy} className="w-full py-2 font-semibold text-accent">Cancel</button>
          </div>
        </div>
      )}
    </>
  );
}
