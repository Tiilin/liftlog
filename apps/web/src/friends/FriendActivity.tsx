import { useLiveQuery } from "dexie-react-hooks";
import { useEffect } from "react";
import { friendPost, muscleSplit, musclesOf } from "../activity/post";
import { MuscleSplit } from "../activity/MuscleSplit";
import { PostHeader } from "../activity/PostHeader";
import { Avatar } from "../Avatar";
import { db } from "../data/db";
import { ChevronRight } from "../icons";
import { ExerciseThumb } from "../library/ExerciseImage";
import { PageHeader } from "../profile/PageHeader";
import { navigate } from "../router";
import { WorkoutHighFive } from "./FriendPost";
import { loadFriends, useFriendsState } from "./store";

/** A friend's workout on a page of its own: what they share of it, never weights or reps. */
export function FriendActivity({ userId, friendId, workoutId }: { userId: string; friendId: string; workoutId: string }) {
  const { data } = useFriendsState(userId);
  useEffect(() => {
    if (!data) void loadFriends(userId);
  }, [data, userId]);
  const f = data?.friends.find((x) => x.userId === friendId);
  const w = data?.feed?.find((x) => x.kind === "workout" && x.id === workoutId && x.userId === friendId);
  const known = useLiveQuery(async () => (w?.kind === "workout" ? await db.exercises.bulkGet(w.exercises.map((e) => e.exerciseId)) : []), [w?.id]);
  if (!data || !known) return null;
  if (!f || w?.kind !== "workout") {
    return (
      <main className="mx-auto flex max-w-md flex-col gap-4 px-4 pb-28 pt-4">
        <PageHeader title="Activity" parent="/friends" />
        <p className="text-muted">You can see what friends did in the last two weeks.</p>
      </main>
    );
  }
  const post = friendPost(w, known);
  const split = muscleSplit(w.exercises.flatMap((e, i) => (known[i] ? [{ ...known[i], sets: e.sets ?? 1 }] : [])));
  const muscles = musclesOf(known);
  return (
    <main className="mx-auto max-w-md px-4 pb-28 pt-4">
      <PageHeader title="" parent={`/friends/${friendId}`} />
      <PostHeader kind={post.kind} avatar={<button aria-label={`${f.name}'s profile`} onClick={() => navigate(`/friends/${friendId}`)}><Avatar name={f.name} userId={f.userId} hash={f.avatarHash} /></button>} name={f.name} when={post.when} title={post.title} place={post.place} stats={post.stats} />
      <div className="mt-5 flex items-center gap-3"><WorkoutHighFive userId={userId} f={f} workout={w} /></div>
      {muscles && <MuscleSplit muscles={muscles} split={split} className="mt-5" />}
      {post.exercises.length > 0 && (
        <section aria-label="Exercises" className="mt-5">
          <h2 className="mb-2 pl-1 font-semibold">Exercises</h2>
          <ul className="flex flex-col divide-y divide-border overflow-hidden rounded-2xl bg-surface">
            {w.exercises.map((e, i) => (
              <li key={e.exerciseId}>
                <button disabled={!known[i]} onClick={() => navigate(`/exercises/${e.exerciseId}`)} className="flex w-full items-center gap-3 px-3 py-3 text-left active:bg-surface-2">
                  <ExerciseThumb exercise={known[i]} name={e.name} className="h-12 w-12" />
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold leading-snug">{e.name}</span>
                    {e.sets !== undefined && <span className="text-sm text-muted"><span className="font-semibold text-fg">{e.sets}</span> {e.sets === 1 ? "set" : "sets"}</span>}
                  </span>
                  {known[i] && <span className="shrink-0 text-muted"><ChevronRight /></span>}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
