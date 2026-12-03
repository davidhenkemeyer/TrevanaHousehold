# Quest Mode: heroes, bosses, and titles (future enhancement)

Status: idea, not scheduled. Written December 2026 from the owner's pitch, with design notes added.

## The pitch

Every family member makes a hero, such as a fighter, mage, or rogue. The XP they already earn from chores becomes damage against a dungeon boss. Each approved chore pushes the bar forward. Bosses start small (a rat, a goblin) and grow, ending with the Ancient Dragon. Beating bosses earns titles such as "Goblin's Bane" and "Dragon Slayer".

The aim:

- **Make Trevana stand out:** no chore app pairs a real adventure with fair, capacity-based scheduling.
- **Make chores fun:** kids should want to find extra things to do around the house.

## Why it fits what's already built

Quest Mode is a new layer over systems that already exist, not a second economy:

| Already built                                         | In Quest Mode                                 |
| ----------------------------------------------------- | --------------------------------------------- |
| XP for approved chores (`xpFor`: 1 per effort minute) | Damage to your current boss                   |
| Levels (`levelFor`)                                   | Hero level, shown on the hero card            |
| Streaks and streak saves                              | Your campfire stays lit; saves are potions    |
| Badges (Pro)                                          | Titles, chosen and shown under your name      |
| Family goal (Pro)                                     | A family boss everyone fights together        |
| Job board (Pro)                                       | The quest board: bounties anyone can take     |
| Celebration (confetti on level-ups)                   | Hit sparks on Done, a victory scene on a kill |
| Daily capacity per person                             | Boss size, so little kids aren't left behind  |

Because damage is just XP, nothing about approval, rewards, or fairness changes. A family can turn Quest Mode off and keep everything. Quest Mode is another way of looking at the same progress.

## The behavior rules still apply (non-negotiable)

The Branding Suite's principles are product rules, and a fantasy skin makes them easy to break by accident:

- **The hero never loses.** Bosses don't hit back. There's no hero HP, no death, and no "the boss won".
- **Bosses never heal.** A missed day costs nothing; the boss just waits. Progress is never taken away.
- **No sibling leaderboards.** Each hero fights their own boss at their own size. The only shared fight is co-op (the family boss), where everyone's XP fills one bar.
- **Kids see only their own progress,** as today. Parents see everyone's.
- **Nothing is for sale:** no loot boxes, no paid gear, no gems, no random paid rewards. Gear is earned only.

## Heroes

- **Classes (flavor, not stats):**
  - Knight / Fighter
  - Mage
  - Rogue
  - Ranger
  - Healer
  - Bard
  - Tinkerer, a household-themed class: gadgets, a wrench-sword, goggles
- **Looks:** body type, skin tone, hair, face, and colors, chosen freely. Every class has male, female, and neutral looks, and anyone can pick any of them.
- **A companion,** such as a cat, fox, owl, or tiny dragon whelp. This is a natural tie-in for families with the Pets chores: feeding the real cat could also feed the companion.
- **Class affinity, cosmetic only:**
  - Each class has "home turf" rooms: Mage the kitchen (potions), Ranger outdoors and pets, Rogue the bedrooms (stealth tidying), Knight laundry (armor care), and so on.
  - A chore on home turf lands a **critical hit**: a bigger animation and a line like "Critical! The dishes never stood a chance."
  - It gives **no extra XP**. XP stays honest, because it also feeds levels and the family goal, and parents rely on it being fair.
- Parents make heroes too. Kids love seeing Mom as a rogue.

## The boss ladder

### Sizing: "fair by design," applied to bosses

A boss's HP is set in **days of that hero's own expected XP**, from their weekly capacity. A 5-year-old with 20 minutes a day and a parent with 60 minutes a day both beat the Goblin Scout in about 3 good days. Nobody is left behind, and siblings don't compare, because their bosses are sized differently.

- **HP is fixed when the fight starts:** `HP = days × average daily XP at the time`. Changing capacity mid-fight doesn't move the goalposts.
- **Overkill carries over:** damage beyond a boss's HP carries into the next fight, so a big Saturday isn't wasted.

### Chapters (a first draft: original monsters, with a few household jokes)

| Chapter              | Bosses (about how many good days each)                                                                   | Titles earned                                |
| -------------------- | -------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| 1. The Cellar        | Giant Rat (2), Gloop the Slime (3), **The Dust Bunny King** (3)                                          | Rat Catcher, Slime Scrubber, Bane of Bunnies |
| 2. The Goblin Woods  | Goblin Scout (3), **The Sock Goblin** (4, steals one of every pair), Goblin Chief (5)                    | Goblin's Bane, Sock Seeker, Chief Toppler    |
| 3. The Murky Fen     | Bog Troll (5), **The Laundry Hydra** (6; each load done cuts off a head), Fen Witch (6)                  | Troll Toppler, Hydra Hewer, Witchbreaker     |
| 4. The Frostpeaks    | Ice Wolf Pack (6), Stone Golem (7), Frost Giant (8)                                                      | Wolfsbane, Golem Breaker, Giantsfall         |
| 5. The Sunken Ruins  | Haunted Armor (8), **The Clutter Lich** (9; everything left on the floor feeds it), the Shadow Wyrm (10) | Ghostlight, Lichbane, Wyrmsbane              |
| 6. The Dragon's Peak | Ember Drake (10), Twin Wyverns (12), **The Ancient Dragon** (21)                                         | Drakebane, Wyvern Rider, **Dragon Slayer**   |

That's about 130 good days to the dragon: a long arc of four to six months for a steady kid. That's the right length for a habit. A kid who reaches the dragon has kept chores up for half a year.

- **After the dragon: "The Second Age."** The ladder starts over with elite versions (Elder Goblin Chief, and so on), new gear tints, and star titles ("Dragon Slayer ★"). The game never ends, and nothing earned resets.
- **The monster list must stay original.** Use classic folklore creatures (goblins, trolls, hydras, dragons), never named monsters from published games or settings.

### Feel

- **Done:** a hit spark, and the boss bar inches forward with the XP number flying off it.
- **Approved later by a parent:** the hit lands then, with a little "Your parent confirmed the hit!" note. This reinforces the review loop instead of hiding it.
- **Boss defeated:** a short victory scene (reusing `Celebration`), the title, and any gear drop. It's celebrated once, like today's level-ups (`features/progress/celebrate.ts`).
- **Boss "barks"** in the digest and on Today, short and kid-safe: "The Sock Goblin is down to its last sock!" or "The Laundry Hydra has 2 heads left."

## Titles, gear, and the hero card

- **Titles** come from bosses and from today's badge milestones, retold:
  - First chore: "Apprentice"
  - 7-day streak: "Keeper of the Flame"
  - Chore mastery: "Master of the Scullery" (kitchen), "Keeper of Beasts" (pets), "Lord of the Lawn" (outdoors)
  - The hero picks one active title, shown under their name: "Maya, Goblin's Bane".
- **Gear** comes from boss kills: a helmet, a cape, a weapon, and companion accessories. It's purely cosmetic and shown on the hero.
  - Gear is derived from bosses beaten, so it can't be lost or spent.
- **The hero card,** on Today and Me, shows the hero, level, active title, the current boss with its HP bar, and the campfire (streak).

## Extra quests: getting kids to find more to do

This is the owner's "find other things to do around the house" goal:

1. **The quest board** (today's job board, renamed in Quest Mode): parents post bounties ("Clean out the car: 40 XP + 2 coins").
2. **Proposed quests (new):** a kid taps "I did something extra!", describes it, adds a photo if they like, and suggests how big it was. A parent approves it, adjusts the XP, or declines kindly. Approved proposals become damage like any chore.
   - Limits keep it honest: proposals go through review, there's a daily cap per kid, and parents can turn proposals off.
   - Over time, the app can suggest proposals from the starter list ("Nobody's cleaned the microwave in a while…").
3. **Weekly side quests,** chosen by the app from the family's own starter list and capacity: "This week: help with one Outdoors chore." Finishing one earns a bonus title or gear piece, not bonus XP.

## The family boss (the co-op raid)

The family goal becomes a raid boss the whole family fights, such as "The Mess Monster of the Garage", with everyone's XP filling its bar. It's co-op by design: the screen shows the bar and everyone's heroes standing together, never a ranking. Beating it unlocks the family's treat (pizza night) plus a family banner for the home screen.

## Settings and ages

- **Family setting:** Quest Mode on or off. Off is today's view; nothing is lost either way.
- **Per-person setting:** a 15-year-old may find it babyish, so anyone can switch to the plain view for themselves. Their XP still counts in the family raid.
- **Tone:** cartoony, cozy, and bright, not gory. Bosses are funny or majestic, never scary for a 5-year-old. Defeated bosses wander off sulking; they don't die on screen.

## Plans and pricing

Quest Mode is a strong reason to buy Pro, so:

- **Basic** gets Chapter 1 (the Cellar: three bosses and their titles) as a taste.
- **Pro** gets the whole ladder, the family raid, gear, and the Second Age.
- When Pro ends, the current fight pauses and is shown as "resting at camp". It's never lost. Titles and gear stay.

This follows the existing rule that Pro ending pauses features and never takes anything away.

## How it would be built (sketch)

- **Domain** (`packages/domain/src/quests.ts`, pure): the ladder (chapters, bosses, day-sizes, titles, gear), `bossHp(days, avgDailyXp)`, damage and overkill, which titles and gear a history unlocks, and class affinity for critical-hit flavor. Fully unit-tested.
- **State,** following the "never store balances" rule:
  - Damage is computed from `XpEntry` sums since each fight started, never stored as a number.
  - Store only what's chosen or fixed at a moment:
    - `Hero` (class, looks, companion, active title)
    - `BossFight` (boss key, HP fixed at start, started and defeated times)
    - `TitleAward` (like `MemberBadge`)
  - `onApproved` closes a fight and opens the next inside the approval transaction, as it does for badges today.
- **Proposed quests:** a new chore-instance source ("PROPOSED") that enters the same review queue and goes through `transition()`, so the existing approval, XP, and audit paths are reused.
- **Contracts and screens:**
  - Hero creation: a fun step at the end of setup and in Me.
  - The hero card on Today, and a boss and title screen.
  - Celebrations reuse `Celebration`.
- **Art** is the real cost. Two options:
  - Commission an illustrator for a consistent set of class bodies and parts, bosses, and gear as layered SVG or PNG.
  - Start with a stylized icon set and simple layered SVG heroes, and upgrade later.
  - Either way, all art must be original or properly licensed.

## Rollout

1. **Heroes and the Cellar:** hero creation, the hero card, three bosses, titles, and hit and victory moments.
2. **The full ladder:** chapters 2–6, gear, digest barks, critical hits.
3. **Quests:** proposed quests and weekly side quests; the quest-board skin.
4. **The family raid and the Second Age.**

Check after phase 1 with real families: do kids open the app more? Do they propose extra chores? Do parents see more chores done on time (the history already records this)?

## Open questions

- Should approval lag (a parent reviews hours later) delay the hit animation, or show a "pending hit" right away? (Suggested: show a ghost hit at once and land it on approval.)
- Should parents be able to set a custom family boss: name, picture, and the treat at the end?
- Will Trevana Team ever reuse this? Probably not: a workplace wants the quiet recognition in [trevana-suite.md](trevana-suite.md). But the boss ladder could suit Trevana Focus for personal goals.
