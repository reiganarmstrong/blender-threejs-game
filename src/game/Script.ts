import type { Effect } from "./Simulation.ts";

// Every word in the story, and when it is said. Views read the clock of a scene through the names of its beats.
export type Who = "Girl" | "Spirit" | "Bald Boy" | "Boy";
export type Actor = Who | "Dog";
export type Icon = "pensive" | "crying" | "sweat" | "anger" | "question" | "heart" | "notice";
interface Cue {
  name: string;
  for: number;
  say?: [Who, string];
  icon?: [Actor, Icon];
  fx?: Effect; // Heard as the beat begins.
}
export interface Beat extends Cue {
  at: number;
  end: number;
}
export interface Script {
  beats: Beat[];
  length: number;
  at: Record<string, number>;
}
// Long enough to read without hurrying, plus whatever silence the joke needs.
export const reading = (line: string) => Math.max(1.25, 0.85 + line.length * 0.047);
const voices = { Girl: "sayGirl", Spirit: "saySpirit", "Bald Boy": "sayBald", Boy: "sayBoy" } as const;
const line = (name: string, who: Who, text: string, rest = 0): Cue => ({ name, say: [who, text], for: reading(text) + rest, fx: voices[who] });
const beat = (name: string, seconds: number, fx?: Effect, icon?: Cue["icon"]): Cue => ({ name, for: seconds, fx, icon });
function script(...cues: Cue[]): Script {
  let length = 0;
  const beats = cues.map((cue) => ({ ...cue, at: length, end: (length += cue.for) }));
  return { beats, length, at: Object.fromEntries(beats.map((b) => [b.name, b.at])) };
}

export const scripts = {
  // A game of fetch, and what came back.
  fetch: script(
    beat("toss", 1.5, "toss"),
    beat("plunge", 1, "ferns"),
    beat("wait", 1.3),
    beat("sneeze", 0.7, "sneeze"),
    beat("yelp", 1, "yelp", ["Girl", "question"]),
    line("what", "Girl", "What’ve you got?"),
    beat("trot", 1.5),
    line("stop", "Spirit", "Could you get him to stop for a second?"),
    beat("untangle", 1.5, "tug"),
    beat("search", 1.7),
    line("rest", "Girl", "Where’s the rest of you?"),
    line("abandoned", "Spirit", "My body abandoned me.", 0.2),
    line("why", "Girl", "Why?"),
    line("creative", "Spirit", "We had a creative disagreement.", 0.3),
    beat("tree", 1.8),
    line("built", "Spirit", "He’s up there. He built all that to make me walk back."),
    beat("below", 0.8),
    line("long", "Girl", "That’s a long walk."),
    line("yes", "Spirit", "Yes."),
    beat("ferns", 1.8, "ferns"),
    line("help", "Girl", "Come on. We’ll help you."),
    line("offer", "Girl", "Here. You can stay in this until we get your body back. We’ll call it our Friendship Stick."),
    beat("fold", 2.4, "fold"),
    beat("hush", 0.9),
    beat("sit", 2.3, "wag"),
  ),
  // Bald Boy makes a small adjustment.
  ledge: script(beat("stretch", 1.1, "stretch"), beat("pinch", 1), beat("push", 1, "shove"), beat("check", 1.1, "hm")),
  thorns: script(beat("last", 1.2, "plant"), beat("admire", 1.1, "hm"), beat("heel", 0.5, "prick"), beat("hop", 1.6)),
  fire: script(beat("catch", 1.1), beat("crumple", 1, "crumple"), beat("spark", 0.9, "spark"), beat("spread", 1, "stamp"), beat("smother", 1.1, "ignite"), beat("wide", 1.5)),
  thanks: script(beat("breath", 1.1), beat("leaf", 0.9, "pluck"), line("thanks", "Spirit", "Thank you both for helping me. I don’t know what I’d do without you two.", 0.3), beat("smile", 1.4, "warm", ["Dog", "heart"])),
  confront: script(
    beat("enter", 6.8),
    line("you", "Bald Boy", "You."),
    line("hello", "Spirit", "Hello."),
    line("friends", "Bald Boy", "You brought friends."),
    line("did", "Spirit", "I did."),
    line("dog", "Bald Boy", "And a dog.", 0.5),
    line("like", "Bald Boy", "I like the dog."),
    line("everyone", "Spirit", "Everyone likes the dog."),
    line("said", "Girl", "He said you two had a creative disagreement."),
    beat("eyebrow", 1.1, "hm"),
    line("tell", "Bald Boy", "Did he tell you what he did?"),
    beat("sink", 1.7, "slide", ["Spirit", "sweat"]),
    // The pond, when there was still one of them.
    beat("ripple", 1.1, "pond"),
    beat("comb", 1.7),
    line("finished", "Bald Boy", "I’d just finished combing it.", 0.2),
    beat("grin", 1.5, "hm"),
    beat("birds", 2.9, "scrape"),
    beat("laugh", 1.9, "laugh"),
    line("funny", "Spirit", "Oh, come on. It’s funny."),
    beat("feel", 1.1, "pat"),
    line("grow", "Spirit", "It’ll grow back."),
    beat("yank", 0.8, "yank"),
    beat("sail", 2.4, "sail"),
    beat("stare", 1.3),
    line("keep", "Bald Boy", "YOU GOT TO KEEP IT?!", 0.4),
    line("shaved", "Girl", "You shaved your head for a laugh?"),
    line("wanted", "Spirit", "I wanted to see how we’d look."),
    line("monsters", "Girl", "And you made all those monsters?"),
    line("walk", "Bald Boy", "I wanted him to have a long, difficult walk."),
    line("path", "Girl", "You gave him a path all the way back to you."),
    beat("away", 1.2),
    line("thought", "Bald Boy", "I thought he might have something to say when he got here."),
    beat("waits", 1),
    line("sorry", "Spirit", "I’m sorry. I didn’t think you’d take it this badly."),
    line("entire", "Bald Boy", "You shaved our entire head!"),
    line("face", "Spirit", "I thought we had the face for it."),
    beat("twitch", 1.5, "grumble", ["Bald Boy", "anger"]),
    beat("snap", 0.9, "lock"),
  ),
  // Laid over the fall, which keeps its own time.
  mane: script(beat("reach", 5.75), line("missed", "Bald Boy", "Oh, I’ve missed this.", 0.2), beat("grow", 2.25), beat("tear", 1.35, "sob", ["Spirit", "crying"]), beat("light", 4.05)),
  reunion: script(
    beat("shrink", 2, "moths"),
    beat("plop", 0.8, "plop"),
    beat("sniff", 0.9, "sniff"),
    beat("lick", 1.5, "lick"),
    beat("wipe", 1),
    beat("out", 1.4, "peek"),
    line("sorry", "Spirit", "I’m sorry.", 0.9),
    line("again", "Spirit", "Can we get back together?"),
    beat("arms", 1.9, "grumble"),
    line("fine", "Bald Boy", "Fine. But don’t make me go bald again!"),
    beat("embrace", 2.4, "fold"),
    beat("whole", 1.2, "whole"),
    beat("sprout", 1.9, "sprout"),
    beat("groove", 1.3),
    line("now", "Girl", "So… what do we do with the Friendship Stick now?", 0.2),
    beat("thump", 1.5, "wag"),
    beat("beg", 1.7, "whine"),
    beat("nod", 1.3),
    beat("give", 1.3, "warm"),
    beat("back", 0.9),
    beat("bolt", 2.2, "bolt"),
    beat("chew", 1.4, "chew"),
    beat("tear", 2.6, "laugh"),
  ),
  credits: script(beat("away", 5), beat("grab", 5, "laugh"), beat("skid", 4.5, "skid"), beat("chase", 4.5, "laugh")),
  // In play, while the player carries on.
  cinder: script(
    beat("peek", 0.7, "peek"),
    line("made", "Girl", "You made these things?"),
    line("technically", "Spirit", "Technically, he did."),
    line("him", "Girl", "But he’s you."),
    beat("pensive", 2.3, "sigh", ["Spirit", "pensive"]),
  ),
  brows: script(beat("rise", 2.6, "peek"), beat("sink", 0.9)),
  skitter: script(beat("roll", 1.6, "spark"), beat("unfold", 1.1), beat("draw", 1.9), beat("show", 1.3), beat("climb", 2.8, "yelp")),
  sneak: script(beat("reach", 1.5, "sniff"), beat("caught", 1.2, "peek", ["Spirit", "notice"]), beat("innocent", 2, "whine")),
  grove: script(beat("wrist", 1.2), line("down", "Spirit", "You can put me down for a bit."), line("keep", "Girl", "You’ll have to keep up."), beat("stroll", 5)),
  paw: script(beat("left", 0.9), beat("right", 0.9), beat("again", 0.8), beat("round", 1.6, "hm"), beat("stop", 1.2, undefined, ["Dog", "question"])),
  whale: script(beat("unroll", 5.5), beat("pass", 2.2), beat("wave", 4.4, "call")),
  dance: script(beat("dance", 2.6, "cheer"), beat("seen", 0.8), beat("wilt", 1.8, "sigh")),
} satisfies Record<string, Script>;
export type Act = keyof typeof scripts;
export const beatAt = (act: Act, time: number) => scripts[act].beats.find((b) => time < b.end) ?? null;
