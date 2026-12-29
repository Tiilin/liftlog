import { isoWeek, type ProfileSummary } from "@liftlog/shared";
import { useEffect } from "react";
import { friendTrees, trunkOf } from "../data/tree-rings";
import { useToday } from "../data/today";
import { ChevronRight } from "../icons";
import { navigate } from "../router";
import { TreeView } from "../tree/TreePage";
import { TreeSlice } from "../tree/TreeSlice";
import { loadFriends, useFriendsState } from "./store";

/** A friend's trees on their profile: this year's, and the years before beside it. */
export function FriendTreeCard({ friendId, name, summary }: { friendId: string; name: string; summary: ProfileSummary }) {
  const trees = friendTrees(summary, new Date(`${useToday()}T12:00:00`));
  const tree = trees.at(-1);
  if (!tree) return null;
  const now = tree.rings.at(-1)!;
  const open = (year: number) => navigate(`/friends/${friendId}/tree/${year}`);
  return (
    <section aria-label={`${name}'s trees`} className="rounded-2xl bg-surface p-4">
      <button onClick={() => open(tree.year)} aria-label={`Open ${name}'s ${tree.year}`} className="flex w-full items-center gap-4 text-left">
        <TreeSlice rings={tree.rings.slice(0, -1)} {...trunkOf(tree)} done={now.workouts} goal={summary.weeklyGoal} seed={`${friendId}${tree.year}`} className="h-36 w-36 shrink-0 drop-shadow-md" />
        <span className="min-w-0 flex-1">
          <span className="block text-lg font-bold tabular-nums">{name}'s {tree.year}</span>
          <span className="block text-sm text-muted">Week {isoWeek(now.start)} of {tree.weeks}</span>
        </span>
        <ChevronRight />
      </button>
      {trees.length > 1 && (
        <ul data-no-swipe className="mt-3 flex gap-4 overflow-x-auto border-t border-border pt-3">
          {trees.slice(0, -1).reverse().map((t) => (
            <li key={t.year} className="shrink-0">
              <button onClick={() => open(t.year)} aria-label={`Open ${name}'s ${t.year}`} className="flex flex-col items-center">
                <TreeSlice rings={t.rings} {...trunkOf(t)} seed={`${friendId}${t.year}`} className="h-20 w-20" />
                <span className="text-sm font-semibold tabular-nums">{t.year}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** A friend's trees to touch, like one's own. */
export function FriendTreePage({ userId, friendId, year }: { userId: string; friendId: string; year: number | null }) {
  const { data } = useFriendsState(userId);
  const today = useToday();
  useEffect(() => {
    if (!data) void loadFriends(userId);
  }, [data, userId]);
  const f = data?.friends.find((x) => x.userId === friendId);
  const trees = f?.summary ? friendTrees(f.summary, new Date(`${today}T12:00:00`)) : [];
  return f && trees.length ? <TreeView userId={friendId} trees={trees} goal={f.summary!.weeklyGoal} friend={f.name} first={year} /> : null;
}
