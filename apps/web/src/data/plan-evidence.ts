import type { GoalSport, TrainingProfile } from "@liftlog/shared";

/**
 * What the rules in goal-plan.ts, goal-week.ts, training-week.ts and programs.ts build on, shown to the user as it is: some are
 * studied, some are what coaches usually do, and some are only our own judgement. A rule that is
 * changed or added there is changed or added here too.
 */
export const GRADES = { studied: "Studied", partly: "Partly studied", judgement: "Not studied" } as const;
export interface Evidence {
  grade: keyof typeof GRADES;
  rule: string;
  why: string;
  links: { label: string; url: string }[];
}
const pmc = (label: string, id: string) => ({ label, url: `https://pmc.ncbi.nlm.nih.gov/articles/${id}/` });
const FRANDSEN = pmc("Frandsen 2025", "PMC12421110"), FOKKEMA = pmc("Fokkema 2020", "PMC7496388"), WANG = pmc("Wang 2023", "PMC10171681"), SMYTH = pmc("Smyth 2021", "PMC8506252");

export function evidenceFor(sport: GoalSport): Evidence[] {
  const run = sport === "running";
  return [
    {
      grade: run ? "studied" : "partly",
      rule: "The long session grows by 10 % at most",
      why: `Among 5,205 runners, a run more than 10 % longer than the longest of the last 30 days came with more injuries.${run ? "" : " It hasn't been studied for this sport, so we use the runners' limit."} It shows a link, not a guarantee.`,
      links: [FRANDSEN],
    },
    run
      ? {
          grade: "studied", rule: "How long the longest run gets",
          why: "With 441 marathon runners, those who stayed under 25 km in training finished about 13 minutes slower than those who reached 30 to 35 km. Before a half marathon most of 556 runners reached 15 to 21 km, and those who ran further were a little faster. For shorter races it is our own judgement.",
          links: [FOKKEMA],
        }
      : {
          grade: "judgement", rule: "How long the longest session gets",
          why: `We found no good studies for this sport. ${sport === "skiing" ? "Training guides for Vasaloppet often say at least half of the race, and the plan aims for about two thirds." : "The distances are our own judgement."}`,
          links: [],
        },
    {
      grade: run ? "studied" : "partly",
      rule: "Most of it is easy",
      why: "In 119,452 marathon runners, the faster ones did more training, and nearly all of the extra was easy. One faster session a week is our choice.",
      links: [{ label: "Muniz-Pumares 2024", url: "https://uhra.herts.ac.uk/id/eprint/11487/" }, pmc("Silva Oliveira 2024", "PMC11329428")],
    },
    {
      grade: sport === "swimming" || sport === "skiing" ? "partly" : "studied",
      rule: "Less before the day, but just as fast",
      why: `Fourteen studies together: about half the training for up to three weeks, at the same speed and as often, gives better times. They were mostly on well-trained runners and cyclists.${run ? " In 158,000 marathon runners, a steady three-week taper went with times about 2.6 % better." : ""}`,
      links: run ? [WANG, SMYTH] : [WANG],
    },
    ...(sport === "running" ? [{
      grade: "partly" as const, rule: "Strength stays in the plan",
      why: "Heavy lifting can make running take less energy. How much to do before a race is our own judgement.",
      links: [{ label: "Llanos-Lagos 2024", url: "https://repository.essex.ac.uk/37272/" }],
    }] : []),
    {
      grade: run ? "partly" : "judgement",
      rule: "Easy weeks after the day",
      why: `${run ? "In a trial with 64 marathon runners, easy running from two days after did no harm. " : ""}How many weeks to take it easy is our own judgement.`,
      links: run ? [{ label: "Martínez-Navarro 2020", url: "https://pubmed.ncbi.nlm.nih.gov/33251988/" }] : [],
    },
    { grade: "judgement", rule: "An easier week every fourth", why: "Many coaches do this. We found no studies that show it is needed in endurance training, so skip it if you feel fresh.", links: [] },
    { grade: "judgement", rule: "Half of before after a break", why: "Fitness drops within weeks without training, but no study says exactly where to start again. We start low to be on the safe side.", links: [pmc("About breaks: Zheng 2022", "PMC9398774")] },
  ];
}

const pubmed = (label: string, id: string) => ({ label, url: `https://pubmed.ncbi.nlm.nih.gov/${id}/` });
const ACSM = pubmed("ACSM 2026", "41843416");

/** Guided yoga (yoga-plan.ts). */
export function yogaEvidence(): Evidence[] {
  return [
    {
      grade: "studied", rule: "Six slow breaths a minute",
      why: "In 31 studies, breathing slowly gave a calmer heart rhythm and a lower pulse and blood pressure while it was done. What it does for stress was less clear, and so was how long it lasts. A little longer out than in is our own choice.",
      links: [{ label: "Shao 2024", url: "https://link.springer.com/article/10.1007/s12671-023-02294-2" }],
    },
    {
      grade: "partly", rule: "How long to hold a pose",
      why: "Stretching makes you more flexible, with the most to gain from about four minutes in a session, from 189 studies. They tested ordinary stretching and not yoga. The times for each style are what teachers usually use.",
      links: [pubmed("Ingram 2024", "39614059")],
    },
    { grade: "judgement", rule: "Which poses, and in what order", why: "Settle in, get warm, stand, sit and lie down is how a class usually goes. The poses for each focus and level are our own choice, not from a yoga school.", links: [] },
  ];
}

/** Stretching after a workout (stretch-plan.ts). */
export function stretchEvidence(): Evidence[] {
  return [
    {
      grade: "studied", rule: "It is for flexibility, not against sore muscles",
      why: "Stretching after training took one point off soreness on a scale of 100 the day after, which is next to nothing, and didn't bring strength back faster. So skip it with a good conscience when you don't feel like it.",
      links: [pubmed("Herbert 2011", "21735398"), pmc("Afonso 2021", "PMC8133317")],
    },
    {
      grade: "studied", rule: "Stretching makes you more flexible",
      why: "That is clear from 189 studies together, and it builds up when you keep doing it.",
      links: [pubmed("Ingram 2024", "39614059")],
    },
    {
      grade: "partly", rule: "Half a minute or a little more in each",
      why: "Guidelines from the American College of Sports Medicine say 10 to 30 seconds at a time, and about a minute in all for a muscle. Five minutes don't reach that for everything, so what you trained the most comes first.",
      links: [{ label: "ACSM guidelines", url: "https://www.acsm.org/blog-detail/acsm-certified-blog/2021/03/18/stretching-and-flexibility-guidelines-update" }],
    },
    { grade: "judgement", rule: "Which stretches", why: "One or two common stretches for each muscle, standing ones first and lying ones last. Which ones is our own choice.", links: [] },
  ];
}

/** A session with a heavy set and back-off sets (heavy-plan.ts, powerlifting.ts). */
export function powerliftingEvidence(): Evidence[] {
  return [
    {
      grade: "partly", rule: "One heavy set, then back-off sets",
      why: "In two six-week trials with 25 powerlifters in all, one heavy single per session was enough to get stronger, and those who also did two lighter sets of three at 80 % gained more. They were all men who already competed. The third back-off set, and 90 % after three or five reps, are our own judgement.",
      links: [pmc("Androulakis-Korakakis 2021", "PMC8435792")],
    },
    {
      grade: "studied", rule: "The weight follows how hard it feels",
      why: "Choosing the weight by effort made people about as strong as fixed percentages of their max, from 15 studies together. So you never need to test your max to use this.",
      links: [pmc("Zhang 2022", "PMC8762534"), pmc("Helms 2018", "PMC5877330")],
    },
    {
      grade: "partly", rule: "Back-off sets change when you were off by two reps or more",
      why: "People guess about one rep wrong on average, and better with heavy weights, so one rep off changes nothing. After that it is 4 % a rep, the same step as in a trial with 21 trained men.",
      links: [pubmed("Halperin 2022", "34542869"), pmc("Helms 2018", "PMC5877330")],
    },
    {
      grade: "judgement", rule: "Five reps for beginners, one for the most experienced",
      why: "The trials with heavy singles were done on competing lifters. We found none on beginners, so they start with more reps and fewer sets.",
      links: [],
    },
    {
      grade: "partly", rule: "Two to three supporting exercises",
      why: "Powerlifters and their coaches usually do one to three for each lift, with six to ten reps. That is what they do, not a test of whether it works better.",
      links: [pmc("Androulakis-Korakakis 2021", "PMC8435792")],
    },
    {
      grade: "judgement", rule: "A variation for where it gets hard",
      why: "Pauses, pins and boxes are common among lifters. We found no trials that show they fix a weak point, so do the lift you like best, or skip this part.",
      links: [],
    },
    {
      grade: "partly", rule: "Lighter sets on the way up",
      why: "Eleven studies on warming up disagree, but warm-up sets that get close to the day's weight may help. The exact steps are our own judgement.",
      links: [{ label: "Ribeiro 2021", url: "https://revistas.rcaap.pt/motricidade/article/view/21143" }],
    },
  ];
}

/** Blocks of weeks and the way to a meet (block-plan.ts). */
const PERIODS: Evidence[] = [
  {
    grade: "partly", rule: "The weeks are not all the same",
    why: "In 35 studies together, planned changes in sets and weight gave a little more strength than the same thing every week, when the work was equal. It helped people used to lifting and showed no clear gain for beginners. The steps from five reps to three to one are common, but not tested against others.",
    links: [pubmed("Moesgaard 2022", "35044672")],
  },
  {
    grade: "studied", rule: "Heavy and lighter days in the same week",
    why: "Among those used to lifting, changing from day to day or week to week gave more than only going heavier for months. That is why a day with more reps stays beside the heavy one, when you train four days or more.",
    links: [pubmed("Moesgaard 2022", "35044672")],
  },
];
const EASY_WEEK: Evidence = { grade: "judgement", rule: "How long a block is, and the lighter week", why: "Four, six or eight weeks, with a lighter one at the end, is what many coaches do. We found no studies on which is best.", links: [] };
export const blockEvidence = (): Evidence[] => [...PERIODS, EASY_WEEK, ...powerliftingEvidence().slice(1, 3)];

const TRAVIS_TAPER = pubmed("Travis 2021", "34846328");
export function meetEvidence(): Evidence[] {
  return [
    {
      grade: "partly", rule: "Half as much in the last 7 to 10 days",
      why: "That is what most of 364 lifters in the US and Canada said they do, and Croatian champions cut about as much. They were asked what they do, it isn't a test of what works best.",
      links: [TRAVIS_TAPER, { label: "Grgic 2017", url: "https://www.bib.irb.hr/859294" }],
    },
    {
      grade: "partly", rule: "When the last heavy and last light days are",
      why: "Most did their last heavy squat and deadlift 7 to 10 days before, and rested from the deadlift for about six days and from squat and bench for about four. The plan follows that as well as the weekdays allow.",
      links: [TRAVIS_TAPER],
    },
    {
      grade: "partly", rule: "Opener at 91 %, second at about 96 %",
      why: "The usual choice of 109 lifters who made all their lifts at world championships, counted from their third attempt. For a first meet we go down to 88 %, which is our own judgement.",
      links: [{ label: "Travis 2021, attempts", url: "https://dc.etsu.edu/etsu-works/9651" }],
    },
    {
      grade: "partly", rule: "Small steps between attempts",
      why: "Among 93,333 lifters, third attempts were missed more often than second ones, and big jumps made that worse, most of all in the bench press. How a good lift felt changes the next weight here, and that part is our own judgement.",
      links: [{ label: "Darragh 2025", url: "https://doras.dcu.ie/31743/" }],
    },
    {
      grade: "judgement", rule: "What you can lift today",
      why: "Worked out from your heavy sets of the last six weeks and how many reps you had left, with the middle of two common formulas. It can be off by some kilos, so trust the day more than the number.",
      links: [],
    },
    {
      grade: "studied", rule: "The rules of the meet",
      why: "Three attempts, steps of 2.5 kg, never a lighter bar, and a minute to hand in the next weight: from the International Powerlifting Federation's rules of March 2026. Other federations can differ, so check with yours.",
      links: [{ label: "IPF rules 2026", url: "https://www.irishpowerliftingfederation.com/wp-content/uploads/2026/03/2026-IPF-Technical-Rulebook-effective-01-March-2026-v3.pdf" }],
    },
    ...PERIODS, EASY_WEEK,
  ];
}

/** The usual week, without a race: only what has to do with what is trained. */
export function weekEvidenceFor(p: TrainingProfile): Evidence[] {
  const has = (...sports: TrainingProfile["sports"]) => sports.some((s) => p.sports.includes(s));
  const lifts = has("strength"), cardio = has("running", "cycling", "swimming", "skiing");
  const olympic = p.focus === "olympic", muscle = p.focus === "muscle";
  const out: (Evidence | false)[] = [
    lifts && !olympic && p.focus !== "powerlifting" && {
      grade: "studied", rule: "Every big muscle group twice a week",
      why: "The American College of Sports Medicine went through 137 research reviews in 2026 and recommends at least two days a week for each. With only one lifting day in your week, that isn't possible.",
      links: [ACSM],
    },
    lifts && muscle && {
      grade: "studied", rule: "Ten sets a week or more for chest, back and legs",
      why: "Muscles grow more with ten sets a week and up, and the weight on the bar matters less as long as the sets are hard. Beginners start with a set less per exercise, which is our own judgement.",
      links: [ACSM, pubmed("Lopez 2021", "33433148")],
    },
    lifts && p.focus === "powerlifting" && {
      grade: "partly", rule: "Squat, bench and deadlift come first",
      why: "Strength grows with practice of the lift itself, and a little more when it is spread over more days, from 67 studies. Which other exercises go with them is our own judgement.",
      links: [{ label: "Pelland 2024", url: "https://doi.org/10.51224/SRXIV.460" }],
    },
    lifts && (p.focus ?? "general") === "general" && {
      grade: "studied", rule: "Medium weights and fewer sets",
      why: "It is enough to get stronger and build some muscle. Heavier weights give more strength and more sets give more muscle, so change what you train for if one of them matters most.",
      links: [ACSM, pubmed("Lopez 2021", "33433148")],
    },
    ...(lifts && p.focus === "powerlifting" ? powerliftingEvidence().slice(0, 4) : []),
    lifts && (p.focus === "stronger" || p.focus === "powerlifting") && {
      grade: "studied", rule: "Heavier weights for strength",
      why: "Strength grows most with heavy weights, about 80 % of the most you can lift once, for two or three sets. Lighter sets work too, for muscle and general fitness.",
      links: [ACSM, pubmed("Lopez 2021", "33433148")],
    },
    lifts && !olympic && {
      grade: "studied", rule: "Stop with a couple of reps left",
      why: "Going until you can't do one more rep gives no clear extra strength. For muscle, sets that end close to it seem a little better.",
      links: [ACSM, { label: "Robinson 2024", url: "https://doi.org/10.1007/s40279-024-02069-2" }],
    },
    lifts && !olympic && {
      grade: "partly", rule: "How long to rest",
      why: "For strength, two minutes or more suits those used to lifting, and one to two is enough for beginners. For muscle, resting longer than a minute seems slightly better.",
      links: [pubmed("Grgic 2018", "28933024"), pubmed("Singer 2024", "39205815")],
    },
    lifts && olympic && {
      grade: "judgement", rule: "The Olympic lifts",
      why: "Few sets of two or three reps with long rests is how lifters usually train. We found no good studies on how to plan it for beginners.",
      links: [],
    },
    cardio && {
      grade: has("running") ? "studied" : "partly", rule: "The long session goes on from what you have done",
      why: `It is never more than 10 % longer than your longest in the last 30 days, since longer jumps came with more injuries among 5,205 runners.${has("running") ? "" : " It hasn't been studied for your sport."}${p.aim === "further" ? " It grows as you do them, up to a limit for each sport." : ""} With nothing logged, it follows how used to it you say you are.`,
      links: [FRANDSEN],
    },
    cardio && {
      grade: "partly", rule: "Mostly easy, with some of it fast",
      why: "In 119,452 marathon runners, the faster ones did more training, and nearly all of the extra was easy. How to share it out over a week like yours is our own judgement.",
      links: [{ label: "Muniz-Pumares 2024", url: "https://uhra.herts.ac.uk/id/eprint/11487/" }],
    },
    has("running", "cycling", "skiing") && p.aim === "faster" && {
      grade: "studied", rule: "Intervals of two minutes or more",
      why: "In 53 trials, intervals gave better fitness than steady training when they were at least two minutes long, with fifteen minutes or more of hard work. Beginners start with one minute, to get used to it.",
      links: [pubmed("Wen 2019", "30733142")],
    },
    has("swimming") && {
      grade: "judgement", rule: "The swims",
      why: "How many lengths, how fast and how long to rest is how swimmers usually train, not something we found good studies on for people who swim for fun.",
      links: [],
    },
    p.aim === "start" && has("running") && {
      grade: "judgement", rule: "Running and walking in turns",
      why: "Beginners start with one minute of running and two of walking. The idea is common, but the exact minutes are our own judgement, and they don't grow by themselves.",
      links: [],
    },
    lifts && cardio && {
      grade: "studied", rule: "Lifting and cardio in the same week",
      why: "In 43 studies, cardio didn't get in the way of muscle or strength. Explosive strength can suffer when both are done in the same workout, so they get days of their own.",
      links: [pubmed("Schumann 2022", "34757594")],
    },
    has("skiing") && {
      grade: "partly", rule: "Strength for skiing, less of it in the season",
      why: "Heavy lifting may help double poling, from a review of ten studies. One session a week can keep the strength you have built. Which months to do what is our own judgement.",
      links: [pmc("Ski strength 2022", "PMC9179959"), pubmed("Spiering 2021", "33629972")],
    },
    has("calisthenics") && {
      grade: "partly", rule: "Your own body as the weight",
      why: "Push-ups gave the same strength and muscle as an equally heavy bench press, in a small trial with 18 men. The order of the skills is our own judgement.",
      links: [pmc("Kikuchi 2017", "PMC5812864")],
    },
    has("yoga") && {
      grade: "partly", rule: "Holding the poses",
      why: "Stretching makes you more flexible, with the most to gain from about ten minutes a week for each muscle, from 189 studies. A short flow doesn't reach that for every muscle. Which poses, and in what order, is our own judgement.",
      links: [pubmed("Ingram 2024", "39614059")],
    },
    has("crossfit") && {
      grade: "judgement", rule: "Functional fitness",
      why: "A review of 31 studies found only two strong ones, and no clear effect when they were put together. We found nothing on how many days a week is best, so take a rest day when you need one.",
      links: [pmc("Claudino 2018", "PMC5826907")],
    },
    {
      grade: "studied", rule: "How much is enough for your health",
      why: "The World Health Organization suggests 150 to 300 minutes a week that make you a little out of breath, or half of that when it is hard, and strength on two days. Walks count too, and a little is always better than nothing.",
      links: [pmc("WHO 2020", "PMC7719906")],
    },
    { grade: "judgement", rule: "Which day is which", why: "How the days are shared between what you train, and in what order, is our own judgement. Move them as you like.", links: [] },
  ];
  return out.filter((e) => e !== false);
}
