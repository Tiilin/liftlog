# Crosscut

An offline-first workout tracker where every week of training leaves a ring in your tree, built as a PWA for iPhone, and it works on Android Chrome too. Log sets fast without signal, follow routines that alternate heavy and light days, and watch your lifts go up.

Crosscut is a hobby project for personal use and a few friends. It is not published to an app store or monetized.

<p align="center">
  <img src="docs/screenshots/workout.png" width="250" alt="Workout tab: the next session of the week, Start workout, Routines and Exercises">
  <img src="docs/screenshots/logging.png" width="250" alt="Logging sets with personal record badges and a rest timer">
  <img src="docs/screenshots/progress.png" width="250" alt="Estimated one-rep max chart for Barbell Squat">
</p>

## Features

### Log a workout, even offline

*Start workout* asks what to train: an empty workout, [cardio](#run-ride-walk-swim-and-ski) such as a run, a routine, or a [session](#sessions-and-circuits) made of several. Your own, the ones friends share with you and ready-made ones are on the same tab, next to the exercise library. Log sets per exercise: weight × reps, reps only, time, distance & time, or weight & distance for carries and sled work (kg × metres). Last session's values are prefilled, warm-ups and other set types are one tap away, and every write lands on the phone first, so the gym's basement has no say in it.

- **Smart progression:** when you train a routine, each exercise says when there is something new to aim for today, such as 97.5 kg × 5 with +2.5 kg, based on how last time went and on the [2026 ACSM guidelines](https://acsm.org/science-spotlight-acsm-releases-new-position-stand-on-resistance-training/) for strength training. Tap it to see why, or to repeat last time instead. Turn it off in Settings and the *Previous* column is back
- **Goals:** pick one or several exercises on the Profile, a weight and a pace, and the suggestions follow that plan so the weight doesn't run away. Or choose to keep your level
- **Rewards while logging:** a set that beats last time gets a chip, and a new all-time best gets a *New PR* badge
- **Finish page:** finishing a workout opens a full-screen recap: a headline such as *Weekly goal reached* or *2 new PRs*, time, total lifted and sets, what you lifted compared with a real object (about a hippo, say), how much more than last time on the same routine and day, this week's ring growing on your tree, and any badge you just unlocked. It only ever shows what went well
- **Past workouts at a glance:** each exercise in a finished workout is one line (4 sets, 8 reps, 72.5 kg); tap it for every set. A trophy marks the sets that were personal records, for weight, volume or estimated 1RM
- **Stretch what you trained:** the finish page offers 2 to 5 minutes of stretching for the muscles you just used. A drawn figure and a voice guide you through it, or only bells, or nothing. Don't feel like it? Just tap Done
- **Muscle map:** a front and back figure on the finish page and on every past workout shows which muscles you trained, main ones in full colour and the ones that helped in a lighter tint
- **Swipe to delete:** swipe a set to the left to remove it, during a workout or when planning a routine. *Undo* stays for a few seconds
- **Rest timer** starts when you complete a set and stays correct when the screen sleeps. A loud chime tells you rest is over, and a short lower beep warns you when 10 seconds are left (can be turned off in Settings → Workouts). Each exercise card has a *Rest* chip to change it in one tap, next to a *Note* chip for adding a note
- **Plate calculator** on barbell lifts draws the bar with the plates for each side, colour-coded by size, and lets you pick your bar and the plates your gym has right in the sheet (turn it off in Settings if you don't need it)
- **Swipe to go back:** on iPhone, swipe right anywhere on a page to go back to where you were, with the page before showing underneath
- **Menus that fit the app:** the ⋯ menu, set types, rest times, *Log as* and filters open the app's own bottom sheet, with the current choice checked, instead of the phone's system picker. Confirmations such as *Discard this workout?* use the same sheet instead of a system alert. Swipe a sheet down to close it

<p align="center">
  <img src="docs/screenshots/start-workout.png" width="250" alt="Start workout: an empty workout, cardio, routines or sessions">
  <img src="docs/screenshots/logging.png" width="250" alt="Active workout with completed sets and a running rest timer">
  <img src="docs/screenshots/next-step.png" width="250" alt="Today's goal for the bench press: the suggestion and why, same as last time, the goal and the last sessions">
  <img src="docs/screenshots/goals.png" width="250" alt="Goals on the Profile: bench press 97.5 of 105 kg and squat 130 of 140 kg, with when to expect them">
  <img src="docs/screenshots/finish.png" width="250" alt="Finish page: Weekly goal reached, 52 min, 4,350 kg, 8 sets, about a camper van, two PRs and sets that beat last time">
  <img src="docs/screenshots/muscle-map.png" width="250" alt="Finish page scrolled to the muscle map: a front and back figure with the trained muscles coloured and named">
  <img src="docs/screenshots/stretch-offer.png" width="250" alt="Finish page offering five minutes of stretching for the muscles just trained">
  <img src="docs/screenshots/stretching.png" width="250" alt="Guided stretching: a drawn figure leaning against a wall in a calf stretch, with the time left">
  <img src="docs/screenshots/plates.png" width="250" alt="Plate calculator drawing a bar with a 25 and a 15 kg plate per side for 100 kg, with plate and bar choices below">
  <img src="docs/screenshots/exercise-menu.png" width="250" alt="Exercise menu sheet with Log as choices, Superset with next and Remove exercise">
</p>

### Run, ride, walk, swim and ski

*Start workout → Cardio* starts a clock for a run, trail run, mountain bike ride, road ride, walk, pool swim, open water swim, or cross-country skiing on snow, roller skis or a SkiErg. The clock can be paused and stays right when the phone is locked or the app is closed. Stop it, type in the distance, and Crosscut works out your pace (min/km) or average speed (km/h); swims are in metres with pace per 100 m, and a pool swim can be entered as lengths of a 25 or 50 m pool; time, distance and note can be corrected afterwards. An activity counts toward your weekly goal, streak and calendar like any workout, but not in sets per muscle group. There is no GPS tracking.

**From a Garmin watch:** paste a personal key from Garmin Connect under Settings → Data → Garmin, choose what to bring over from the last 30 days, and new runs, rides, walks, swims and cross-country skiing are there when you open Crosscut, with average heart rate and climb. An activity you also timed in Crosscut gets the watch's numbers instead of showing up twice. Everyone connects with a key of their own; Garmin's keys are personal and for non-commercial use.

<p align="center">
  <img src="docs/screenshots/activity-clock.png" width="250" alt="A run in progress: a large clock at 48:30 with Pause and Stop">
  <img src="docs/screenshots/activity-result.png" width="250" alt="Run done: 9.2 km in 48 min 30 s, a pace of 5:16 per km">
  <img src="docs/screenshots/swim-result.png" width="250" alt="Pool swim done: 70 lengths of a 25 m pool make 1,750 m, a pace of 2:11 per 100 m">
  <img src="docs/screenshots/garmin.png" width="250" alt="Garmin connected: two runs and a ride from the last 30 days to choose from">
</p>

### Workout of the day

*Routines → Today's WOD* has a new functional fitness workout every day, the same for everyone who uses Crosscut. Don't feel like it? Ask for another idea, pick one of 13 well-known ones like Cindy, Fran and Murph, or make your own from the gym's whiteboard. There are three kinds: for time, as many rounds as possible (AMRAP) and every minute on the minute (EMOM). Choose *Beginner*, *Intermediate* or *Rx*, and weights, moves and reps change to fit.

A big clock and one large button keep count while you work, with beeps when it's time to go. Your result is saved with your best to beat next time. Do the day's WOD several days in a row for a streak (one rest day a week is fine), and see how your friends did on the same one, with the level and weight they used. A WOD counts toward your weekly goal like any workout, but not in sets per muscle group.

<p align="center">
  <img src="docs/screenshots/wod.png" width="250" alt="Today's WOD, a 15 minute AMRAP, with a streak and how Sam and Robin did">
  <img src="docs/screenshots/wod-level.png" width="250" alt="Fran at Intermediate: 21-15-9 of thrusters at 30 kg and band pull-ups">
  <img src="docs/screenshots/wod-clock.png" width="250" alt="Cindy in progress: time left and a large button counting rounds">
</p>

### Sessions and circuits

A routine is one kind of training: strength, a circuit, guided yoga, a WOD, a warm-up, skill practice or a cool-down. A **session** puts several of them in a row, such as a warm-up, your upper day and a kettlebell circuit. Change a routine and every session with it follows. Under way, each part opens and closes on its own, and you can add another part whenever you like, also to an empty workout.

**Circuits** run on a clock with work and rest, or by reps in your own time. Beeps tell you when to go, and every round is saved as sets.

Short on ideas? *Functional fitness* is a new session every day, around the WOD, with the warm-up, skill, strength and core that fit in the 30, 45 or 60 minutes you have. There are also circuits and sessions for home and for a pair of dumbbells. Sessions can be shared with friends, just like routines.

**Powerlifting** has a session of its own: pick squat, bench press or deadlift and where it gets hard. Work up to one heavy set, say how many more reps you had in you, and the lighter back-off sets get their weight from it. Then a variation for your weak point and some supporting exercises. Routines can use the same heavy set and back-off sets. As with the training plan, you can read which parts are studied and which are not.

**Train in blocks, or for a meet.** Blocks take the heavy sets from five reps to three to one over 4, 6 or 8 weeks, then a lighter week. Have a powerlifting meet, or want a day to test your lifts? Pick the date and the plan counts backwards from it, eases off before the day and suggests an opener, second and third attempt from your recent heavy sets. On the day, say how each lift felt and get the next weight to hand in.

**Guided yoga** moves on by itself, so the phone can stay on the floor. Pick flow, hatha, yin or rest, 10 to 45 minutes and what to focus on, and a calm recorded voice says each pose in good time while a drawn figure shows it. Prefer quiet? Use only bells, or no sound at all. The poses you do are saved, so they count for your week, your muscles and the yoga badges.

<p align="center">
  <img src="docs/screenshots/session-start.png" width="250" alt="Starting Functional fitness: choose 30, 45 or 60 minutes and untick parts you don't have time for">
  <img src="docs/screenshots/session.png" width="250" alt="A session under way: the warm-up is done, strength is open and the rest are folded">
  <img src="docs/screenshots/powerlifting.png" width="250" alt="Starting a squat session: the lift, reps in the heavy set, where it gets hard and today's weights">
  <img src="docs/screenshots/back-off-sets.png" width="250" alt="A heavy set of squats done, asked how many more reps were possible, and the back-off sets with their weight">
  <img src="docs/screenshots/meet.png" width="250" alt="A meet in March: weeks left, three attempts for each lift and the heavy set week by week">
  <img src="docs/screenshots/meet-day.png" width="250" alt="The day of the meet: two squats done, how the last one felt and the next weight on the bar">
  <img src="docs/screenshots/circuit.png" width="250" alt="A circuit on the clock: seconds left of the exercise and what comes next">
  <img src="docs/screenshots/yoga-options.png" width="250" alt="Starting guided yoga: style, length, focus, level and guide">
  <img src="docs/screenshots/guided-yoga.png" width="250" alt="Guided yoga under way: a drawn figure in Triangle Pose, what to do and the time left">
</p>

### A training plan that fits you

*Get a training plan* on the Workout tab asks what you train: strength (all-round, stronger, muscle, powerlifting or Olympic lifts), functional fitness, calisthenics, yoga, running, cycling, swimming or cross-country skiing, one or several, and which matters most. Say where you train and how many days, and you have a week with a session for each day, from squat days with weights to intervals and yoga flows. *Up next* shows what is left this week, and anything you log ticks off a session of its kind.

Start a day right away. Swap any exercise for others that train the same muscles with what you have, including your own, do a day somewhere else, use one of your own routines instead, or save the days as routines to change as you like. What you train also comes first in the exercise list and the charts, and nothing is hidden.

**Where you train** holds home and your gyms, each with its equipment, the dumbbells and kettlebells you really have, your bar and plates. Suggested weights, smart progression and the plate calculator stick to weights that exist there. When the next dumbbell is a big jump away, you build up reps first.

**Train for a race or a distance.** Pick 5 km, a half marathon, Vasaloppet or a distance of your own, and a day, with a time if you want one. The plan counts backwards from it: your longest session grows a little at a time from what you have logged, then you ease off before the day and get easy weeks after it. Miss a week and the rest is worked out again from where you are. If the day is too close, it suggests a shorter distance or a later one.

**Built on research, and honest about it.** *What the plan is based on* lists the rules with links to the studies, such as at most 10 % longer than your longest run of the last month and at least ten sets a week to build muscle, and says which parts nobody has studied.

Your main sport can also change over the year, such as skiing in winter and running in summer. Skiers get a whole year: snow in the season, then an easy month, roller skis, running and strength over the summer, and SkiErg intervals as winter gets closer. Any ski session can be moved between snow, roller skis and SkiErg.

<p align="center">
  <img src="docs/screenshots/training-questions.png" width="250" alt="What do you train? Eight kinds of training to choose from, two of them picked">
  <img src="docs/screenshots/training.png" width="250" alt="Your plan is ready: running and strength sessions spread over four days, two of them done">
  <img src="docs/screenshots/race-goal.png" width="250" alt="A half marathon in May: weeks left, and the longest run week by week up to the day">
  <img src="docs/screenshots/plan-evidence.png" width="250" alt="What the plan is based on: each rule marked as studied or not, with links to the studies">
  <img src="docs/screenshots/training-year.png" width="250" alt="A skier's year in October: pre-season, with SkiErg intervals and roller skis in the week">
  <img src="docs/screenshots/program-day.png" width="250" alt="One day of the plan at home: each exercise with sets, reps and a button to swap it">
  <img src="docs/screenshots/program-swap.png" width="250" alt="Swapping an exercise: suggestions first, then the rest of the library for the same muscles that can be done at home">
  <img src="docs/screenshots/place.png" width="250" alt="Editing Home: the dumbbells there are, 6, 10 and 16 kg">
</p>

### Routines with heavy and light days

Routines can switch between heavy and light variants by week, every other session, or manually. Light targets are suggested from heavy ones (about 75 % of the weight, more reps; carries keep the distance with a lighter load), an exercise can be used on both days or just one, and the start sheet shows which variant is up next, with every exercise's sets, reps and weight spelled out.

Plan each exercise set by set: warm-ups, drop sets, pyramids and rep ranges such as 8 to 12. Exercises are reordered by dragging and can have their own rest time and log type (weight & reps, reps, time, distance & time or weight & distance). Routines also support notes and supersets.

Share a routine with friends: open it and tap the share button. They get an invite behind the bell on the Friends page (and a push notification), can look through the exercises first, and once they accept, the routine shows up in their list marked "Shared by" you, with your targets. They follow it rather than get a copy: when you change the routine, their app gets the change. They can't edit it, but they can save their own copy or unsubscribe, and you can stop sharing with someone at any time.

<p align="center">
  <img src="docs/screenshots/start-routine.png" width="250" alt="Starting the Upper routine with Heavy suggested for week 51">
  <img src="docs/screenshots/routine-editor.png" width="250" alt="Routine editor: a table of sets with kg and reps per exercise, and tabs for the heavy and light day">
  <img src="docs/screenshots/share-routine.png" width="250" alt="Sharing the Lower routine: Sam follows it, Robin can be invited">
</p>

### Exercise library and progress

Close to 900 exercises from [free-exercise-db](https://github.com/yuhonas/free-exercise-db) with images and instructions (without its duplicates), plus 36 calisthenics exercises of our own (front lever, planche, L-sit, pistol squat and more, with instructions, each with an animation), paused squat and paused bench press, 12 exercises common in functional fitness (thrusters, wall balls, double-unders, SkiErg and more) and 47 yoga poses from [Yoga API](https://github.com/alexcumplido/yoga-api/) by Alexandre C. (held for time, with Sanskrit names, each with an animation of our own). Everything is searchable, browsable by category (Strength, Stretching, Cardio, Plyometrics, Yoga) and filterable by muscle and equipment, both in the library and when adding exercises to a workout. The ones you logged most recently come first. A *Calisthenics* chip gathers the bodyweight strength moves on bars, rings and the floor. A *Functional* chip gathers the moves common there, from cleans and snatches to burpees and rowing. A *Pregnancy* chip lists a curated set of pregnancy-friendly exercises and poses based on [ACOG's guidance](https://www.acog.org/womens-health/faqs/exercise-during-pregnancy), with a reminder to talk to your midwife or doctor; the app never asks or stores whether you are pregnant. Each exercise has a history chart with estimated 1RM, heaviest weight, best set, volume and reps, and can be filtered by heavy or light days. Calisthenics, yoga and 26 common strength exercises (squat, bench press, Romanian deadlift, curls, cable rows and more) are animated: a hand-drawn figure shows how the move is done: into position, the hold or the rep, and back, with the working muscles coloured and stronger where it is hardest. Yoga has its own calmer look, with a mat and a disc behind that swells with the breath, and strength exercises are seen at an angle with the bar, bench or cable machine they need. Animations can be paused, and start paused when the phone asks for reduced motion. The share button on an exercise opens the iPhone share sheet with a link to it (or copies the link on desktop), so you can send a friend the move you mean; the link opens that exercise in the app, after sign-in if needed.

**Create your own exercises** when a machine or variation is missing, in the library or right in the middle of a workout. Only a name is needed; add how it's logged, the equipment, the muscles (tap them on the figure) and how to do it if you like. While you type, similar exercises that already exist are suggested. Your own get a *Yours* chip, work offline, sync to your other devices and stay private, except in routines you share.

<p align="center">
  <img src="docs/screenshots/library.png" width="250" alt="Exercise library with search, category chips and filters">
  <img src="docs/screenshots/create-exercise.png" width="250" alt="New exercise: Belt squat, logged as weight and reps on a machine, with quadriceps and glutes as main muscles">
  <img src="docs/screenshots/library-calisthenics.png" width="250" alt="Calisthenics chip with bodyweight strength exercises">
  <img src="docs/screenshots/exercise-animation.png" width="250" alt="Animated figure holding a front lever, with the working muscles in copper">
  <img src="docs/screenshots/library-yoga.png" width="250" alt="Yoga poses, each with a drawn figure">
  <img src="docs/screenshots/yoga-animation.png" width="250" alt="Animated figure in Tree Pose on a yoga mat, with the working muscles in copper">
  <img src="docs/screenshots/library-pregnancy.png" width="250" alt="Pregnancy chip with curated exercises and a note to talk to your midwife or doctor">
  <img src="docs/screenshots/exercise.png" width="250" alt="Barbell Squat with an animated figure at the bottom of the squat, a barbell on its back and the working muscles in copper">
  <img src="docs/screenshots/progress.png" width="250" alt="Progress chart for Barbell Squat">
</p>

### Profile and statistics

Your own profile picture (picked from the photo library or camera, resized on the phone before upload, and shown to your friends too), a weekly goal and week streak, a 12-week chart of duration, volume or reps, and statistics per period with a muscle distribution chart (six muscle groups against the period before, tap one for its muscles and exercises). **Activities**, the profile's second tab, has everything you have done as cards: when and where, the numbers, the muscles you trained or how a run compares with your last ones, and which friends gave it a high-five. *My exercises* lists every exercise you have trained with sessions, last date and your current best, searchable and sortable, and opens its progress chart. *Body weight* keeps a log of weigh-ins (today and your last weight are filled in, so logging is one tap) with a week, month or year chart, and syncs between your devices. Everything except the picture is computed on the phone from your own data.

<p align="center">
  <img src="docs/screenshots/profile.png" width="250" alt="Profile with workouts, streak, this year's tree and weekly chart">
  <img src="docs/screenshots/activities.png" width="250" alt="Activities on the profile: each workout as a card with gym, time, volume, sets, exercises and trained muscles">
  <img src="docs/screenshots/my-exercises.png" width="250" alt="My exercises with sessions, last date and estimated 1RM per exercise">
  <img src="docs/screenshots/body-weight.png" width="250" alt="Body weight with the latest weigh-in, change over the last year and a weekly chart">
  <img src="docs/screenshots/statistics.png" width="250" alt="Statistics for the last 30 days with a radar chart of sets per muscle group">
</p>

### Every week leaves a ring

A crosscut is the cut through a tree that shows its rings. Your training grows a tree like that: a ring for every week, wider the more you trained, and a new tree every year. Each kind of training is a wood of its own, so a year of heavy lifting looks nothing like a year of running, yoga or swimming. This week is the green ring just inside the bark, whole when you reach your weekly goal. A week off is a thin ring, because trees rest too.

The tree is also your calendar. Scroll in from the bark, week by week, to the heart where the year began. Every workout is a knot in the wood on its day, in a layer of its own, with a trophy when you set a record. Pull the week at the bottom up to see all of it from Monday to Sunday, or down to see more of the rings. Pinch out for the whole tree, and pick an earlier year.

Your friends' trees are on their profiles, drawn the same way. They share only how many workouts of each kind a week had.

<p align="center">
  <img src="docs/screenshots/tree.png" width="250" alt="A tree with a ring for every week of 2026, and what the year was made of">
  <img src="docs/screenshots/tree-weeks.png" width="250" alt="Close up in the rings: a few weeks with every workout as a knot in the wood on its day">
  <img src="docs/screenshots/tree-week.png" width="250" alt="A whole week from Monday to Sunday pulled up over the rings">
  <img src="docs/screenshots/friend-tree.png" width="250" alt="Sam's profile with this year's tree and the ones from the years before">
</p>

### Achievements and friends

More than 90 badges, in groups you tap to open: workout counts, streaks and total weight lifted, but also distances (from your first 5 km to 5,000 km on the bike), trophies for beating your best, different yoga poses and functional fitness exercises, WODs, training with friends and goals you reached. Each is a hand-drawn illustration in a bronze, silver or gold medallion (no emoji, so they look the same on iPhone and Android). Each workout also shows what it lifted on its own, from a grand piano to a fire engine. The Friends page shows everyone's week side by side, each on the way to their own goal, and a feed of what friends trained, their new badges and personal records, with a high-five one tap away and who else gave one. Tap a workout for a page of its own, or a friend for their profile, laid out like yours. Press and hold a friend's ring to cheer them on with a few kind words, once a day; they get it as a notification and can answer with a tap: "Thanks!", or "I'm in!" when you asked to train together. Tap a high-five you got to open the workout it was for. Friends see when you trained, where (if you say so: pick a gym or home on the workout), which exercises and how many sets, and how far you ran or rode, never your weights and reps (except on the workout of the day, and personal records, which you can leave out).

**Training together:** pick up to three friends with the *With…* chip on a workout. When you finish, each of them is asked if they want to add it to their own history, and can change weights and reps first. Nothing is saved for them until they say yes. If they logged it themselves too, they choose which one to keep.

Only want one phone out? Turn on *Log Sam's sets too*, for each friend you like: every set gets a line for their weight and reps, filled in with what they did the last time you trained together, or with your own numbers the first time. When the others have the workout too, it adds up to one total: "Together you lifted 12.4 t". You only see each other's sets from workouts you did together. Other friends just see which workout it was and who has added it.

<p align="center">
  <img src="docs/screenshots/achievements.png" width="250" alt="Achievements in groups, with the latest badges and the next ones to reach">
  <img src="docs/screenshots/friends.png" width="250" alt="Friends page with everyone's weekly ring and a feed of friends' workouts">
  <img src="docs/screenshots/friend-workout.png" width="250" alt="Sam's Push workout at Nordic Gym: time, exercises and sets, who gave it a high-five and the muscles trained">
  <img src="docs/screenshots/cheer.png" width="250" alt="Cheering Robin on with one of four phrases">
  <img src="docs/screenshots/friends-notifications.png" width="250" alt="Notifications with a friend request, a shared routine, a friend asking to train together with two answers to pick from, and a high-five">
  <img src="docs/screenshots/train-together.png" width="250" alt="Workout tagged With Sam and Robin, with their sets from last time together on the bench press card">
  <img src="docs/screenshots/log-for-friend.png" width="250" alt="Bench press sets with a line each for Sam's and Robin's weight and reps">
  <img src="docs/screenshots/review-workout.png" width="250" alt="Checking the sets of a workout Sam logged before adding it to your history">
</p>

### Notifications

Once Crosscut is on the Home Screen, turn on notifications in Settings → Notifications and pick what you want: news from friends (requests, shared routines, cheers and answers), a nudge on Wednesday or Saturday evening when your weekly goal or streak needs a workout, and a feel-good summary of your week on Friday afternoon. Nudges never pile on: none once the goal is met or out of reach, and the summary only ever celebrates what you did.

Tapping the Friday summary opens **Your week** (also linked from the tree on Profile): the week's workouts and training days, time and volume, new personal records (the same ones that got a *New PR* badge while logging: weight, reps, time or distance), badges unlocked and sets per muscle group, with earlier weeks a swipe of the arrow away.

<p align="center">
  <img src="docs/screenshots/notifications.png" width="250" alt="Notification settings with friends, streak reminders and Friday summary">
  <img src="docs/screenshots/week.png" width="250" alt="Your week: workouts, totals and new personal records">
</p>

### Settings

The gear on the Profile opens a short menu, Hevy style, where each group has its own page: **Workouts** (weekly goal, default rest timer and 10-second warning, smart progression, RPE, rewards, plate calculator), **Friends & privacy** (what friends see), **Notifications**, **Appearance**, **Data** (sync, import from Hevy, export) and **Account** (Face ID, connected apps, sign out).

<p align="center">
  <img src="docs/screenshots/settings.png" width="250" alt="Settings menu with Workouts, Friends and privacy, Notifications, Appearance, Data, Account and What's new">
  <img src="docs/screenshots/settings-workouts.png" width="250" alt="Workout settings with weekly goal, rest timer, smart progression, RPE and rewards">
</p>

### Always the latest version

When a new version is out, Crosscut asks you to update: one tap and a second later you have it. It never asks in the middle of a workout or while you edit a routine. Afterwards *What's new* shows what changed since last time, once. Every earlier update is listed in Settings → What's new.

<p align="center">
  <img src="docs/screenshots/update.png" width="250" alt="Time for a new version: a full screen with an Update button">
  <img src="docs/screenshots/whats-new.png" width="250" alt="What's new sheet listing the latest features after an update">
</p>

### Light and dark

Follows the system theme, or pick light or dark in Settings → Appearance.

<p align="center">
  <img src="docs/screenshots/profile-dark.png" width="250" alt="Profile in dark theme">
  <img src="docs/screenshots/workout-detail-dark.png" width="250" alt="Workout detail in dark theme: exercises with sets, reps and weight in words, one opened to its sets with a trophy for its records">
</p>

### Invite friends, keep your account safe

Crosscut is by invitation only. Everyone can invite friends by email, up to five unanswered invites at a time. The email has a personal button: one tap and Face ID, and your friend has an account, with no code to wait for. It also has a code for someone who opens the app on their own. The admin sees who invited whom and can turn invites off. You can change your email address, see where you are signed in and sign out a lost phone. You can also delete your account: everything in it goes at once, friends keep the workouts you did together under "Former friend", and you can export your workouts first.

<p align="center">
  <img src="docs/screenshots/join.png" width="250" alt="An invited friend starting with Face ID">
  <img src="docs/screenshots/sign-in-code.png" width="250" alt="Signing in with a 6-digit code from the email">
  <img src="docs/screenshots/invite-friends.png" width="250" alt="Invite friends: two of five invites waiting, one friend joined">
  <img src="docs/screenshots/account.png" width="250" alt="Account: the email with a Change button, Face ID and the devices you are signed in on">
  <img src="docs/screenshots/delete-account.png" width="250" alt="Delete account: what is deleted, what friends keep and an export to take along">
</p>

### And more

- **Sign in with Face ID** (passkeys, fingerprint on Android), with a code by email as fallback, so there is no password to forget
- **Android:** install from Settings → *Install app* in Chrome; notifications work in Chrome without installing
- **Import from Hevy:** bring your history over from Hevy's CSV export (Settings → Data)
- **Export your data:** all workouts as a CSV file in Hevy's format, WODs included with their moves and result, saved through the phone's share sheet. Importing that file into another account brings back each workout's heavy/light tag and links it to the routine with the same name
- **Save a workout as a routine**
- **Claude integration:** an MCP server at `/api/mcp` lets Claude build routines (and see the ones friends share with you) and analyse your training and body weight, with OAuth and read/write scopes

## How it works

| Layer | Choice |
|---|---|
| Frontend | React + Vite PWA, Tailwind CSS, Dexie (IndexedDB) |
| API | Hono on Node |
| Database | Postgres via Drizzle ORM and postgres.js |
| Auth | Better Auth (passkeys + email codes) |
| Shared | Zod schemas in `packages/shared` |
| Tests | Vitest and Playwright |
| Hosting | Render (static site + web service), Postgres on Neon |

The phone is the source of truth while offline. Writes go to IndexedDB and sync incrementally with the API on app start, when coming back online and after finishing a workout. There are no WebSockets and no polling, which keeps hosting near free. See [SPEC.md](SPEC.md) for the architecture, data model and sync design.

```
apps/web         React PWA
apps/api         Hono API and MCP server
packages/shared  Zod schemas and shared logic
packages/db      Drizzle schema, migrations and exercise seed
```

## Development

Requires Node 22+ and pnpm.

```sh
pnpm install
cp .env.example .env   # then fill in DATABASE_URL and friends
pnpm dev               # web + api
pnpm typecheck && pnpm lint && pnpm test
pnpm test:e2e          # Playwright, all API calls mocked; iPhone project plus an Android subset (tag @android)
```

### Updating the screenshots

The screenshots above are captured by Playwright from the real app with made-up demo data (`apps/web/screenshots/demo-data.ts`) and the API mocked, on an iPhone 15 viewport:

```sh
pnpm --filter @liftlog/web screenshots
```

They are written to `docs/screenshots/`.

## Credits

- Exercises and photos: [free-exercise-db](https://github.com/yuhonas/free-exercise-db) (Unlicense)
- Interface icons partly from [Lucide](https://lucide.dev) (ISC)
- Yoga poses: [Yoga API](https://github.com/alexcumplido/yoga-api/) by Alexandre C. (MIT)
- The voices in guided yoga and stretching: made with [Kokoro](https://huggingface.co/hexgrad/Kokoro-82M) (Apache 2.0)
