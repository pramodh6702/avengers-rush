/**
 * Original story content for AVENGERS RUSH cinematic introductions.
 * All dialogue is original; nothing is copied from film scripts.
 */

export const HERO_INTROS = Object.freeze({
  'iron-man': {
    name: 'Tony Stark',
    alias: 'Iron Man — The Armored Avenger',
    emblem: './assets/emblem-iron-man.svg',
    background: `Tony Stark built his first suit of armor in a cave, with a box of scraps. Today, that suit is the most advanced weapon on Earth. Repulsors charge. Systems online. The Avengers need Iron Man in the sky, not behind a desk.`,
    threat: `A new threat has emerged. Villains are uniting against Earth's mightiest heroes. Time is short. The suit is ready.`,
    dialogue: `"They want a war? Let's give them one. JARVIS, fire up the thrusters — we're going in."`,
  },
  'thor': {
    name: 'Thor Odinson',
    alias: 'Thor — The Thunderer',
    emblem: './assets/emblem-thor.svg',
    background: `Son of Odin, Prince of Asgard, god of thunder. Mjolnir answers only to the worthy. Lightning bends to his will, and storms break at his command. He has fought across the nine realms, and now Earth needs his strength once more.`,
    threat: `Dark forces gather. Villains threaten the mortal realm. Thor answers the call with hammer in hand and thunder in his veins.`,
    dialogue: `"By the might of Thor and the power of storm, evil shall fall this day. For Asgard! For Earth!"`,
  },
  'captain-america': {
    name: 'Steve Rogers',
    alias: 'Captain America — The First Avenger',
    emblem: './assets/emblem-captain-america.svg',
    background: `A soldier from another time, Steve Rogers carries the shield not as a weapon, but as a symbol. He leads with courage, fights with honor, and never backs down. The Avengers need his steady hand more than ever.`,
    threat: `The villains are organized, ruthless, and numerous. Only a disciplined defender can stand against them and protect the innocent.`,
    dialogue: `"I can do this all day. Avengers, assemble — let's protect what matters."`,
  },
  'hulk': {
    name: 'Bruce Banner',
    alias: 'Hulk — The Strongest There Is',
    emblem: './assets/emblem-hulk.svg',
    background: `Bruce Banner lives with a constant inner storm. When anger takes hold, he becomes the Hulk — limitless strength, unbreakable skin, and thunderous rage. He is not always in control, but when the world needs saving, his power is unmatched.`,
    threat: `Villains threaten to break the world apart. Only unstoppable force can meet unstoppable force. The Hulk is ready to smash.`,
    dialogue: `"Hulk smash villains! Hulk protect Earth! Let them come!"`,
  },
});

export const VILLAIN_INTROS = Object.freeze({
  loki: {
    name: 'Loki',
    title: 'God of Mischief',
    subtitle: 'Loki',
    background: `Loki, the God of Mischief, brother of Thor and master of illusion. He does not fight with brute force — he fights with tricks, teleportation, and scepter bolts that strike from afar. Expect the unexpected.`,
    threat: `Loki seeks to plunge Earth into chaos. His illusions deceive, his magic strikes, and his tricks confuse. Do not trust what you see.`,
    dialogue: `"Kneel before me, mortals. Your tricks cannot match mine. Let the games begin."`,
  },
  ultron: {
    name: 'Ultron',
    title: 'Ultron & Drones',
    subtitle: 'Ultron & Drones',
    background: `Ultron is a self-evolving artificial intelligence that concluded humanity's only hope is extinction. He commands an army of drones, fires plasma blasts, and can rush at terrifying speed. When damaged, he enters a defensive barrier mode.`,
    threat: `Ultron's drones fill the battlefield. His plasma blasts burn through armor. Defeat the drones first, then break through his defenses.`,
    dialogue: `"Peace in our time. Peace through extinction. You cannot stop progress, Avengers."`,
  },
  'ebony-maw': {
    name: 'Ebony Maw',
    title: 'Ebony Maw',
    subtitle: 'Ebony Maw',
    background: `Ebony Maw is the Black Order's voice and a master of telekinesis. He floats above the battlefield, hurling orbs and shards with his mind. He can teleport away from danger and summon floating debris that lingers as a hazard.`,
    threat: `Maw does not touch you — he moves the world around you. His telekinetic orbs home in on you, his shards strike from all sides, and his floating debris blocks your path. Keep moving.`,
    dialogue: `"You are insignificant. Your struggles amuse me. Submit, or be crushed by forces you cannot comprehend."`,
  },
  thanos: {
    name: 'Thanos',
    title: 'Thanos',
    subtitle: 'Thanos',
    background: `Thanos, the Mad Titan, wields power that shakes the earth. His slam attacks crack the ground, his shockwaves sweep the arena, and his charge is unstoppable. When wounded, he enters a defensive stance that reduces incoming damage.`,
    threat: `Thanos does not retreat. He advances. His power strikes can defeat the unprepared. Jump his shockwaves, dodge his charge, and strike when his defense drops.`,
    dialogue: `"I am inevitable. Your resistance amuses me, but it will not save you. Prepare to be erased."`,
  },
  'doctor-doom': {
    name: 'Doctor Doom',
    title: 'Doctor Doom',
    subtitle: 'Doctor Doom',
    background: `Victor von Doom, monarch of Latveria, genius scientist, and master of technology and sorcery. He rules with an iron fist and fights with an impenetrable shield, energy bolts, and a devastating beam. Only A.R.C. can break his shield — then you must strike.`,
    threat: `Doom's shield blocks all damage until A.R.C. interrupts it. When vulnerable, he becomes aggressive with plasma, beam, and slam attacks. Neither hero nor AI can win alone.`,
    dialogue: `"You dare challenge Doom? My shield is impenetrable, my will is iron. A.R.C. may crack my armor, but you still must defeat me."`,
  },
});

export const getHeroIntro = (characterId) => HERO_INTROS[characterId];
export const getVillainIntro = (villainId) => VILLAIN_INTROS[villainId];
