# Stage 1 — "Visitor Pass" (Kessler Annex, Sub-level B)

> **Guiding principle: the story leads, the mechanics follow.** Paleo-X is a story you play through, not a set of
> mechanics with a story added on. Every rule, room, item and creature behaviour should come from something that
> happens in the story, and the story should teach each rule before the player needs it.

## Why you are here

You play **Dr. Julian Vance**, a paleogeneticist hired to audit specimen welfare for the Corvane Institute.
At 10:00 on a bright Saturday in June he has a meeting at the **Kessler Annex** with **Dr. Elena Rostova**,
the scientific director of QUIET GARDEN. Her email promised "a tour of the cleanest specimen wing in the
company, and coffee". He arrives carrying what anyone carries to a meeting: his **phone** (its torch is the
flashlight), his **car key**, a **visitor pass** emailed the night before, and a notebook.

He has no weapon. Nobody brings a gun to a meeting.

## Who he meets (and doesn't)

| Character | Role in Stage 1 | Where you find them |
|---|---|---|
| **Dr. Julian Vance** | The player. Calm, careful, talks to animals in a low voice. | — |
| **Dr. Elena Rostova** | The person he came to meet. Never appears; speaks through two phone voicemails and her office. She knew something was wrong and invited an outsider as a witness. | Director's Office: her polaroid and an unsent note |
| **Nadia Okafor** | Rostova's assistant at the front desk. Greets Julian, hands him his pass, and walks into the dark corridor with her phone light on to fetch Dr. Rostova. K-6 comes for the light and kills her in front of him. | The front desk (alive); the corridor (blood pool, drag trail, her torn lanyard) |
| **Tomas Reyes** | Night security guard. Made a stand in Cold Storage with a stun SMG and kept a voice log. | Cold Storage (remains, the SMG, his recorder as a bonus) |
| **Dr. Priya Shah** | Wet Lab technician on the Saturday shift. Was preparing K-6's sedative. | Wet Lab A (blood, remains, the strong sedative vial) |
| **Specimen K-6 "Wader"** | A theropod-like rebuilt animal, 3.6 m long. Hunts by sound and light. Escaped pen 2 at 09:52. | Anywhere |

## How the stage unfolds (the uncanny curve)

1. **Atrium (happy).** Sun through a glass roof, plants, a coffee kiosk, a cast of a sauropod skeleton
   hanging overhead. Muzak. **Nadia** waves from the front desk, her coffee still steaming. She hands Julian
   his visitor pass, says Dr. Rostova's phone is off again, and goes to fetch her.
2. **The first death (the creature's introduction).** Nadia switches on her phone light and walks into the dark
   corridor. She calls for Rostova. Something clicks in the dark. K-6 charges out of the east end, runs her down
   in front of Julian and drags her away, her light still on, until it goes out. A blood pool, a drag trail and her
   torn lanyard stay on the floor. This scene is in the game engine, not a cutscene, and it teaches the stage's
   main rule before the player needs it: **it hunts the light.** Until it happens, K-6 does not move anywhere else.
3. **Security Office (disturbed).** Chairs pushed back, a radio left on. The guard's **dart rifle** is in the
   open armory locker with three darts — the first tool that can stop anything. The staff keycard is here.
4. **Deeper (ravaged).** Wet Lab A and Specimen Holding are where it happened: blood on the floor, a lab
   coat, Priya's remains, bent bars on pen 2. Cold Storage is where Tomas made his stand.
5. **Power and the lock.** Restore power with the order on the maintenance clipboard; the lights come on
   one by one (cutscene) and the creature's behaviour turns *slightly off*. Rostova's polaroid holds the
   containment lock frequency; tuning it opens the east blast door — and the stage tips into *uncanny*.
6. **Exit.** The goods lift. As the doors close, the atrium's muzak is still playing, far away.

## Rooms: purpose and condition

Condition drives furnishing: **pristine** (tidy, all lights full), **used** (lived in, mess, a few lamps dim),
**disturbed** (left in a hurry: tipped chairs, spilled papers, flickering lamp), **ravaged** (K-6 was here:
smashed furniture, broken lamps, scratches, blood and remains).

| Room | Purpose | Condition | Key contents |
|---|---|---|---|
| Atrium | Public entrance, visitor check-in, café | pristine | Front desk with visitor log, badge and warm coffee; kiosk; planters; benches; sauropod cast; brochure stand |
| Main Corridor | Spine joining every room | used → blood trail toward the east | Wall signs, fire extinguishers, Nadia's lanyard, a cart |
| Security Office | Guard post, camera monitors, armory | disturbed | Desk with monitors, radio, mug; **dart rifle** in the armory; keycard; filing cabinet |
| Wet Lab A | Sample prep, sedative mixing | ravaged | Benches with vials, pipettes, racks, centrifuge; fume hoods; blood, Priya's remains, sedative **vial** (bonus) |
| Specimen Holding | Three pens behind bars | ravaged | Pen 2 bars bent outward; feeding console; the **ID tag** (bonus); claw marks |
| Server Room | Facility systems, containment lock | used | Racks with blinking LEDs, cable trays, the **lock tuner** |
| Director's Office | Rostova's office | disturbed | Desk with photos and papers, bookshelf, couch; the **polaroid** |
| Locker Room | Staff changing | pristine | Lockers (hide), bench, gym bags, towels |
| Cold Storage | Sample freezers | ravaged | Shelving, freezers; Tomas's remains and the **stun SMG**; the **dictaphone** (bonus) |
| Break Room | Staff kitchen | used | Tables with cups and a half-eaten cake, kitchen, vending machine; the **clipboard** |
| Electrical | Building power | used | Generator, the three **breakers**, maintenance locker (hide) |
| Decontamination | Sterilising specimens and staff | disturbed | Decon frames, gurney, cabinet; the **thermal deterrent** (flamethrower) |
| Goods Lift | The way out | pristine | Lift car behind the blast door |

## Assets developed alongside

- **K-6** — skinned theropod with a 31-bone skeleton, IK walk, tail, breathing; mottled olive-to-bone skin with scars.
- **Phone torch** — narrow, cold-white beam; the only light you start with.
- **Dart rifle** — 1-round, bolt action; darts sedate for 20 s (30 s with Priya's vial). 4 spare max.
- **Stun SMG** — rubber rounds; 8 hits make K-6 stagger and flee. Loud: it hears every burst.
- **Thermal deterrent** — short-range flame; K-6 bolts at once. Burns fuel fast.
- **Ammo** — darts in green crates, SMG mags in grey, fuel canisters in red; supply cabinets in the atrium and Electrical.
