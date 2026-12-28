import type { Friend } from "@liftlog/shared";
import { useLiveQuery } from "dexie-react-hooks";
import { friendPost, type SharedWorkout } from "../activity/post";
import { HighFives } from "../activity/HighFives";
import { PostCard } from "../activity/PostCard";
import { Avatar } from "../Avatar";
import { db } from "../data/db";
import { navigate } from "../router";
import { HighFiveButton } from "./HighFiveButton";
import { friendsAction } from "./store";

/** Gives a friend's workout a high-five, and shows who else did. */
export function WorkoutHighFive({ userId, f, workout }: { userId: string; f: Friend; workout: SharedWorkout }) {
  const sent = f.givenHighFives.some((g) => g.kind === "workout" && g.ref === workout.id);
  return (
    <>
      <HighFiveButton sent={sent} onSend={() => friendsAction(userId, `/${f.userId}/high-fives`, "POST", { kind: "workout", ref: workout.id })} label={`High-five ${f.name}'s ${workout.label}`} />
      <HighFives from={workout.highFives ?? []} byYou={sent} />
    </>
  );
}

/** A friend's workout as a card, in the feed and on their profile (where the name is on the page already). */
export function FriendPost({ userId, f, workout, onProfile = false }: { userId: string; f: Friend; workout: SharedWorkout; onProfile?: boolean }) {
  const known = useLiveQuery(() => db.exercises.bulkGet(workout.exercises.map((e) => e.exerciseId)), [workout.id]);
  return (
    <PostCard
      post={friendPost(workout, known ?? [])}
      person={onProfile ? undefined : { name: f.name, avatar: <Avatar name={f.name} userId={f.userId} hash={f.avatarHash} />, onOpen: () => navigate(`/friends/${f.userId}`) }}
      footer={<WorkoutHighFive userId={userId} f={f} workout={workout} />}
    />
  );
}
