import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { CodeForm } from "./CodeForm";
import { deleteAccount, sendCode } from "./data/account";
import { apiErrorText } from "./data/api";
import { db } from "./data/db";
import { ExportData } from "./export/ExportData";
import { restart } from "./restart";
import { authErrorMessage, writeCachedUser } from "./session";
import { Sheet } from "./sheet";
import { Button, Card } from "./ui";

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Settings → Account → Delete account: what goes, what friends keep, a copy to take along, then a code by email. */
export function DeleteAccount({ email, userId }: { email: string; userId: string }) {
  const mine = useLiveQuery(async () => {
    const own = (r: { userId: string; deletedAt: string | null }) => r.userId === userId && !r.deletedAt;
    return { workouts: await db.workouts.filter((w) => own(w) && w.finishedAt !== null).count(), routines: await db.routines.filter(own).count() };
  }, [userId]);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function start() {
    setError(null);
    const res = await sendCode(email);
    if (res.error) setError(authErrorMessage(res.error, "Couldn't send the code."));
    else setConfirming(true);
  }

  return (
    <>
      <Card className="flex flex-col gap-2">
        <h2 className="font-semibold">What is deleted</h2>
        <p className="text-sm text-muted">
          Everything in your account, right away and for good: {mine ? `${count(mine.workouts, "workout", "workouts")}, ${count(mine.routines, "routine", "routines")}` : "your workouts and routines"}, your own exercises, goals, body weight, profile picture and friends. Apps like Claude lose access.
        </p>
      </Card>
      <Card className="flex flex-col gap-2">
        <h2 className="font-semibold">What friends keep</h2>
        <p className="text-sm text-muted">
          Workouts you did together stay in their history, with "Former friend" instead of your name. Routines you shared disappear from their list.
        </p>
      </Card>
      <h2 className="mt-2 px-1 font-semibold">Take your workouts with you</h2>
      <ExportData userId={userId} />
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <Button onClick={() => void start()} className="mt-2 !bg-danger">Delete my account</Button>
      {confirming && (
        <Sheet label="Delete your account?" title="Delete your account?" onClose={() => setConfirming(false)}>
          <p className="mb-4 px-1 text-sm text-muted">
            This can't be undone. Enter the code we sent to <strong className="text-fg">{email}</strong> to confirm.
          </p>
          <CodeForm
            email={email}
            submitLabel="Delete for good"
            busyLabel="Deleting…"
            destructive
            onCode={async (code) => {
              try {
                await deleteAccount(db, code);
              } catch (e) {
                return apiErrorText(e, "Couldn't delete the account. Try again.", "Couldn't reach the server. Nothing was deleted.");
              }
              writeCachedUser(null);
              restart();
              return null;
            }}
          />
        </Sheet>
      )}
    </>
  );
}
