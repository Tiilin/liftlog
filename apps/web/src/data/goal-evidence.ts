import type { GoalSport } from "@liftlog/shared";

/**
 * What the rules in goal-plan.ts and goal-week.ts build on, shown to the user as it is: some are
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
