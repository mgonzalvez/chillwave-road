# Backlog — visual humor & easter eggs

Parked at milestone close (2026-12-07). Ideas are deliberately small and
fit the house rules: seeded/deterministic (identity gates stay reproducible),
procedural pixel art only, arcade-only gags gated like the HUD furniture.

Delivery systems that already exist and make these cheap:

- seeded billboards with the 3×5 bitmap font (`world/font.ts`)
- the vehicle sprite factory (per-class draw functions, day/night variants)
- named rivals + HUD toasts (`render/hud.ts`, `world/rivals.ts`)
- the drone cam (north-up track view)
- the macOS `.saver` host (toasts via the web app work there too)

## Signage & billboards

1. **Live speed billboard** — "NOW DOING 237 KM/H — IMPRESSIVE", text from
   the player's speed. *(top pick)*
2. **Contradictory road signs** — "STRAIGHT AHEAD" before a hairpin; "NEXT
   EXIT: NOWHERE"; "SLOWING DOWN FOR NO REASON IS STILL DRIVING".
3. **The broken billboard** — flickers/corrupts on sim time (deterministic,
   paused captures stay reproducible).
4. **More portfolio puns** — "PnPFINDER: 709 GAMES, 0 PRINTERS", "CARD
   EXTRACTOR — CUT HERE", "TOKENMAKER: ROUND AND ROUND".

## Traffic

5. **Oversized cargo** — pickup with a giant roof box that sways on curves.
6. **One headlight out** — a night car with a single working headlight pool.
7. **Tractor in the fast lane** — rare, 40% cruise, eventually passed.
8. **Pizza van** — roof sign with a tiny pixel pizza.

## World & sky

9. **Cow on the shoulder** — rare, perfectly still, tiny "DO NOT PET" sign.
10. **The too-tall tree** — one horizon-distance tree at 3× height. Never
    explained.
11. **Dusk bird flock** — V of birds on a sim-time schedule.
12. **Shooting star** — rare night streak; photo-mode bait.

## Arcade HUD & race

13. **Dazed stars** — orbiting pixel stars over the player ~0.5 s after a
    hard contact. *(top pick)*
14. **Rival named "LOADING…"** — flickering name tag (or "404").
15. **Nervous nitro bottle** — trembles/glows when full and unused 5 s.
16. **"BEST (ALLEGEDLY)"** — best-lap label after an impossible improvement
    (nitro-assisted).

## Drone cam

17. **Bird shadow** — dark ellipse sweeping the track occasionally.
18. **Wrong-way car** — rare opposite-direction marker on the shoulder.

## Meta / fourth wall

19. **Konami code → unlock Vaporwave** — completes the theme roster as a
    secret reward (optionally spawns the cow permanently). *(top pick)*
20. **Fake BIOS boot text** — 300 ms "CHILLWAVE BIOS v1.992 · 384K OK ·
    PRESS ANY KEY" on first load of a session.
21. **macOS saver nag** — after 10 min: "YOU'VE BEEN DRIVING FOR 10 MINUTES.
    GO OUTSIDE."

## Suggested first batch

#1 (speed billboard), #13 (dazed stars), #19 (Konami → vaporwave).