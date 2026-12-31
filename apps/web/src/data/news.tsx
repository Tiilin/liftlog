import type { ReactNode } from "react";
import { z } from "zod";
import { ChartIcon, CircleCheckIcon, ClipboardIcon, DumbbellIcon, FlameIcon, HandIcon, HouseIcon, LayersIcon, MegaphoneIcon, RunIcon, SparklesIcon, SwimIcon, SwipeRightIcon, TargetIcon, TrophyIcon, UserIcon, UsersIcon, WatchIcon, YogaIcon } from "../icons";
import { RingMark } from "../tree/Rings";
import { json, localSetting } from "./local-setting";

/**
 * What's new, newest first. Add an entry in the same PR as a change people will notice, in words
 * for someone who only uses the app. Leave out fixes nobody saw. Never change an `id`.
 */
export interface NewsItem {
  id: string;
  /** The day it was released, YYYY-MM-DD. */
  date: string;
  icon: ReactNode;
  title: string;
  text: string;
}

export const NEWS: readonly NewsItem[] = [
  { id: "stretching", date: "2026-12-31", icon: <YogaIcon />, title: "Stretch what you trained", text: "Finish a workout and get a few minutes of stretching for the muscles you just used, with a voice that guides you. Not today? Tap Done as usual. You can turn it off under Workouts in Settings." },
  { id: "meets", date: "2026-12-31", icon: <TrophyIcon size={24} />, title: "Train for a powerlifting meet", text: "Pick the day, and your plan leads up to it with a first attempt for each lift. At the meet it suggests the next weight from how the last one felt. No meet? Train in blocks, from sets of five to heavy singles. Both are under Your plan." },
  { id: "invite-face-id", date: "2026-12-31", icon: <UsersIcon />, title: "Easier for friends to join", text: "Invite a friend, and one tap in the email plus Face ID is all they need. No code to wait for. Send invites under Friends & privacy in Settings." },
  { id: "guided-yoga", date: "2026-12-30", icon: <YogaIcon />, title: "Guided yoga", text: "A calm voice takes you from pose to pose, so you can leave the phone on the floor. Pick a style, 10 to 45 minutes and what to focus on. Find it under Start workout, then Routines." },
  { id: "powerlifting", date: "2026-12-30", icon: <DumbbellIcon />, title: "Powerlifting sessions", text: "Work up to one heavy squat, bench press or deadlift, and the lighter sets after it get their weight from how it went. Find them under Start workout, then Sessions. Tapping Done on a part now ticks the sets you have left." },
  { id: "race-goals", date: "2026-12-30", icon: <TargetIcon />, title: "Train for a race", text: "Pick a distance and a day, and your plan builds up to it from what you have done so far. Find it under Your plan, or Goals on your Profile. Your main sport can change over the year too." },
  { id: "plan-research", date: "2026-12-30", icon: <ClipboardIcon />, title: "A plan built on research", text: "Your week now follows what studies say about training. Long sessions grow from what you have done, and you can read why under What the plan is based on." },
  { id: "sessions", date: "2026-12-30", icon: <LayersIcon />, title: "Sessions and circuits", text: "Put a warm-up, your upper day and a circuit in one session, and go through it part by part. Circuits have a clock that beeps when it's time to go. Try a ready-made one: Start workout, then Sessions." },
  { id: "training-plan", date: "2026-12-30", icon: <SparklesIcon />, title: "One training plan", text: "Find a program and Your training are now one. Get a plan on the Workout page, swap exercises, choose where you train and start a day right away. Running, cycling and the rest are now called Cardio." },
  { id: "swipe-back", date: "2026-12-30", icon: <SwipeRightIcon />, title: "Swipe to go back", text: "On iPhone, swipe right anywhere on a page to go back, not only from the edge. You land where you were in the list." },
  { id: "ring-journey", date: "2026-12-30", icon: <RingMark className="h-6 w-6" />, title: "Step into your tree", text: "Open your tree or the calendar on your Profile and scroll in through the rings, week by week, back to where the year began. Every workout is a knot in the wood. Pull the week up to see all of it." },
  { id: "crosscut", date: "2026-12-30", icon: <RingMark className="h-6 w-6" />, title: "Liftlog is now Crosscut", text: "Same app, new name and a new look. A crosscut is the cut through a tree that shows its rings. Everything you have logged is here as before." },
  { id: "tree-rings", date: "2026-12-30", icon: <RingMark className="h-6 w-6" />, title: "Every week leaves a ring", text: "Your training now grows a tree, a new one every year. Lifting, running, yoga and the rest each have a wood of their own. Find it on your Profile, and your friends' trees on theirs." },
  { id: "training-profile", date: "2026-12-30", icon: <SparklesIcon />, title: "A week that fits you", text: "Tell Crosscut what you train, from powerlifting to yoga and cross-country skiing, and get a week of sessions made for you. Roller skis, skis and SkiErg are now under Activity too." },
  { id: "more-achievements", date: "2026-12-30", icon: <TrophyIcon size={24} />, title: "Lots more achievements", text: "Your first 5 km, 100 km on the bike, trophies, workouts with friends, WODs, yoga and more. What you have already done counts. Find them on your Profile, and tap a group to see them all." },
  { id: "faster-logging", date: "2026-12-29", icon: <SparklesIcon />, title: "Swipe away a set", text: "Swipe a set to the left to delete it, in a workout or a routine. Changed your mind? Tap Undo. And the exercise list now starts with the ones you did last." },
  { id: "share-routine-button", date: "2026-12-29", icon: <ClipboardIcon />, title: "Share a routine faster", text: "The share button now sits next to Edit when you open one of your routines, so you no longer have to go into editing to find it." },
  { id: "set-checks", date: "2026-12-29", icon: <CircleCheckIcon size={24} strokeWidth={2} />, title: "A nicer tick", text: "Finishing a set now feels as good as it should. And today's suggestion only shows up when there is something new to try. Find it any time in the menu of the exercise." },
  { id: "answer-friends", date: "2026-12-28", icon: <MegaphoneIcon />, title: "Answer your friends", text: "Say yes to \"Want to train together?\" or thank a friend for a cheer, right behind the bell on the Friends page. Tap a high-five to see the workout it was for." },
  { id: "activity-cards", date: "2026-12-28", icon: <UserIcon />, title: "New look for profiles and activities", text: "Your profile has an Activities tab with everything you have done, and friends' profiles look the same. Tap a friend's workout to see more, and who else gave it a high-five." },
  { id: "where-you-train", date: "2026-12-28", icon: <HouseIcon />, title: "Where did you train?", text: "Pick your gym or home on a workout and it shows on the card, for your friends too. They now also see the time of day, sets and distances, but never your weights or reps." },
  { id: "tidier-exercises", date: "2026-12-28", icon: <DumbbellIcon />, title: "A tidier exercise list", text: "24 exercises that were in the list twice or belong under Activity are gone. What you logged with them moved along. Runs, rides, walks and swims are under Start workout, in Activity." },
  { id: "change-email", date: "2026-12-28", icon: <UserIcon />, title: "Change your email", text: "New address? Change it under Account in Settings. There you also see where you are signed in, and can sign out a lost or old phone." },
  { id: "garmin", date: "2026-12-28", icon: <WatchIcon />, title: "Connect your Garmin watch", text: "Runs, rides, walks and swims from your watch come in by themselves. Set it up under Data in Settings." },
  { id: "wod-export", date: "2026-12-28", icon: <ClipboardIcon />, title: "WODs in your export", text: "The file you get from Export data in Settings now has your WODs too, with moves, weights and result." },
  { id: "wod", date: "2026-12-27", icon: <FlameIcon />, title: "Workout of the day", text: "Start workout now has WOD: a new one every day, the same for everyone. Pick Beginner, Intermediate or Rx, build a streak and compare with your friends." },
  { id: "set-records", date: "2026-12-27", icon: <TrophyIcon size={24} />, title: "Records in your history", text: "Open a past workout and a trophy shows which sets were your best yet: weight, volume or 1RM." },
  { id: "crossfit-exercises", date: "2026-12-27", icon: <DumbbellIcon />, title: "Functional fitness", text: "The exercise list has a Functional filter, with 12 new ones like thruster, wall ball, double-unders and SkiErg." },
  { id: "strength-animations", date: "2026-12-27", icon: <DumbbellIcon />, title: "Strength in motion", text: "Squat, bench press, deadlift, curls and 22 more now have an animation that shows the whole rep and which muscles work." },
  { id: "swimming", date: "2026-12-27", icon: <SwimIcon />, title: "Swimming", text: "Activity now has pool and open water swims. Enter metres, or count lengths of the pool and let Crosscut do the maths." },
  { id: "invite-friends", date: "2026-12-27", icon: <UsersIcon />, title: "Invite your friends", text: "Everyone can now invite friends to Crosscut, under Friends & privacy in Settings." },
  { id: "sign-in-code", date: "2026-12-27", icon: <UserIcon />, title: "Sign in with a code", text: "New phone or no Face ID? Get a 6-digit code by email and type it into the app. You can also delete your account in Settings." },
  { id: "yoga-animations", date: "2026-12-27", icon: <DumbbellIcon />, title: "Yoga in motion", text: "All 47 yoga poses now have a calm animation that shows the way in, the pose and the way out, and which muscles work." },
  { id: "programs", date: "2026-12-27", icon: <HouseIcon />, title: "Find a program", text: "Answer three questions under Routines and get a week of workouts that fits what you have at home or at the gym, down to the weights." },
  { id: "exercise-animations-drawn", date: "2026-12-27", icon: <DumbbellIcon />, title: "Redrawn animations", text: "All 36 of our calisthenics exercises now have an animation, hand-drawn and easier to follow. New are human flag, archer pull-up and four more." },
  { id: "cheers", date: "2026-12-26", icon: <MegaphoneIcon />, title: "Cheer your friends on", text: "Press and hold a friend under This week and send them some encouragement, once a day." },
  { id: "activities", date: "2026-12-26", icon: <RunIcon />, title: "Run, ride and walk", text: "Start workout now has Activity: start the clock, stop when you are done and enter the distance." },
  { id: "own-exercises", date: "2026-12-26", icon: <DumbbellIcon />, title: "Create your own exercises", text: "Missing a machine or a variation? Tap Create in the exercise list and add it yourself." },
  { id: "update-screen", date: "2026-12-26", icon: <SparklesIcon />, title: "Always up to date", text: "Crosscut now asks you to update when there is a new version, but never during a workout." },
  { id: "smart-progression", date: "2026-12-26", icon: <TargetIcon />, title: "Set a goal, get a plan", text: "Set goals on your profile. Your routines then suggest today's weight and reps, at a pace that lasts." },
  { id: "exercise-animations-2", date: "2026-12-25", icon: <DumbbellIcon />, title: "13 more animations", text: "See how the bar muscle-up, skin the cat, shrimp squat and ten more calisthenics exercises are done." },
  { id: "exercise-animations", date: "2026-12-25", icon: <DumbbellIcon />, title: "See how it's done", text: "Front lever, pistol squat and 15 more calisthenics exercises now have an animation." },
  { id: "calisthenics", date: "2026-12-24", icon: <DumbbellIcon />, title: "Calisthenics", text: "Find bodyweight exercises under their own filter, with new ones like front lever, planche and pistol squat." },
  { id: "whats-new", date: "2026-12-24", icon: <SparklesIcon />, title: "See what's new", text: "After an update, the news shows up here. Find it again in Settings." },
  { id: "several-friends", date: "2026-12-24", icon: <UsersIcon />, title: "Train with several friends", text: "Add up to three friends to the same workout." },
  { id: "high-five", date: "2026-12-24", icon: <HandIcon />, title: "Clearer high-fives", text: "The button shows right away that your high-five was sent." },
  { id: "week-summary", date: "2026-12-23", icon: <ChartIcon />, title: "A calmer Your week", text: "Your week in one summary, with your records and workouts below." },
  { id: "set-by-set", date: "2026-12-23", icon: <ClipboardIcon />, title: "Plan routines set by set", text: "Add warm-ups, drop sets and rep ranges to each exercise." },
  { id: "friends-feed", date: "2026-12-23", icon: <UsersIcon />, title: "New Friends page", text: "See everyone's week and their latest workouts. Requests and invites are behind the bell." },
  { id: "workout-page", date: "2026-12-23", icon: <DumbbellIcon />, title: "Everything starts on Workout", text: "Start a workout, or open your routines and exercises, from one page." },
  { id: "muscle-map", date: "2026-12-21", icon: <UserIcon />, title: "Muscle map", text: "See which muscles you trained when you finish a workout." },
  { id: "finish-page", date: "2026-12-21", icon: <TrophyIcon size={24} />, title: "New finish page", text: "Your records, total lifted and weekly goal when a workout is done." },
];

/** Ids already shown on this device. Null until the first start, which marks everything as seen: a new user has no old version to compare with. */
export const seenNews = localSetting("news.seen", null, json(z.array(z.string())));

/** What came since the last time; nothing on the first start. */
export const unseenNews = (seen: readonly string[] | null) => (seen ? NEWS.filter((n) => !seen.includes(n.id)) : []);

export const markNewsSeen = () => seenNews.set(NEWS.map((n) => n.id));
