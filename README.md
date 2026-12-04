# Outbreak.sim — Zombie Apocalypse Simulator

**Play it:** https://tondopride.github.io/zombiesim/

A top-down simulation of a town and city falling to a zombie outbreak, starting from the first hidden infections. Every resident has a name, a job, a home, a family and nine traits that decide how they react to the dead and to each other. Watch it unfold, or take control of any survivor and play.

## Features

- **Configurable outbreak:** map (small town, city, or both linked by a highway), population, initial infected, incubation time, bite infection chance, zombie speed and toughness, gun ownership, emergency broadcast timing, and world seed.
- **Individual people:** trust, fitness, firearms, melee, crafting, farming, survival, first aid and bravery. Skills improve with use. Jobs shape starting skills and gear.
- **Emergent behavior:** people go to work and sleep at home until they learn the truth. Warnings spread by word of mouth. Survivors form groups, choose and barricade bases, scavenge, share food, treat wounds, and decide what to do with bitten members.
- **Groups and diplomacy:** groups trade, form alliances, merge, extort, clash, and raid each other.
- **Vehicles:** sedans, pickups, vans, police cruisers and ambulances, each with fuel and condition. Groups go on supply runs, siphon fuel, run zombies over, set off car alarms and wreck cars.
- **Farming:** corn, wheat and potatoes that are planted, tended and harvested. Groups till new garden plots, and zombies trample crops.
- **Play as anyone:** select a person and press *Take control*.
- **Stats and tracking:** live counts, a population chart, a sortable roster, a full file per person, a group and diplomacy panel, an event log, and CSV export.
- **Save and replay:** three save slots plus autosave, save export and import, and a replay mode with event markers.
- **Atmosphere:** animated characters, furnished interiors, day and night lighting, weather, blood and muzzle effects, speech bubbles, and synthesized sound.

## Controls (while playing as someone)

| Key | Action |
| --- | --- |
| W A S D / arrows | Move (Shift to sprint) · drive when in a vehicle |
| Click | Shoot whoever is under the cursor |
| Space | Melee · horn when in a vehicle |
| X | Get in or out of a vehicle (nearby group members ride along) |
| U | Siphon fuel from a car / pour fuel cans into yours |
| E | Search a building or a body |
| F | Plant, tend or harvest a field · till a new plot on open grass |
| N | Negotiate with the nearest person |
| B / C / V | Barricade a door / craft a weapon / craft ammo |
| Q / H / G | Eat / use a medkit / give food |
| R / T / Y | Recruit / set base / toggle follow me |
| P · M · Esc | Pause · minimap · release control |

## Running locally

No build step. Open `index.html` in a browser, or serve the folder:

```sh
python3 -m http.server
```

## Files

- `index.html` — page layout and styles
- `engine.js` — simulation: world generation, people, zombies, vehicles, farming, groups and diplomacy, weather, recording, save format
- `view.js` — rendering, lighting, effects, minimap, audio
- `ui.js` — interface, negotiation, save/load, replay, input and the main loop
