# Ebetsu Horizon

A browser-based 3D driving experience set in a stylized Hokkaido / Jozankei area.

**Saito Studios** · New Year 2027 build

## Features
- Drive a Honda Integra DC2 Type R on Hokkaido-inspired roads
- Japanese road details: pavements, painted 止まれ and speed limits, chevrons on bends, reflective studs, blue overhead signs
- Coin parking behind the shops with driveways in, and a fried chicken shop
- Sound & volume menu: master, car, train, water and grass
- Two mountain passes, two cities, a small highway, rice fields, sea and forest
- Temples, shrines, churches, a government hall, shops, vending machines, a railway with level crossings and a train every 3–5 minutes (the Inaho Station train and a coal steam train take turns)
- Sounds for the train (heard from far off), the sea, the rice fields and grass
- Loading screen, title screen and options (graphics, view distance, auto optimize)
- Day / dusk / night cycle + quality presets
- UI in English / 日本語 / Español
- Multiplayer for up to 5 players with a room code
- Chase + cockpit cameras
- Traffic AI, Japanese road signs, vending machine

## Controls
| Key | Action |
|-----|--------|
| W / ↑ | Accelerate |
| S / ↓ | Brake / Reverse |
| A D / ← → | Steer |
| C | Toggle camera |
| T | Cycle time of day |
| G | Cycle graphics quality |

Garage (in the menu): Integra Type R, Silvia S13, Corolla AE86, Toyota Supra, Skyline GT500, Horizon GT, with paint, rims, rear wing and underglow.

Top speeds: the Skyline GT500 is the fastest (215 km/h, up to 250 with a race engine) and is only for players. The Supra is second (170 km/h, up to 205) and also drives around as traffic. The other cars reach 126 km/h, up to 160.

Model credits (CC BY 4.0): [Nissan Skyline (GT500)](https://sketchfab.com/3d-models/nissan-skyline-gt500-7036e4454936469e818bcc05343bc0c8) by JUST GAME, [Toyota Supra - Low Poly](https://sketchfab.com/3d-models/toyota-supra-low-poly-reuploaded-2403b71e75514bf3ae6ddfdeeeec0419) by JiggleSticks.

Tuning (in the menu): engine, brakes, grip, drift setup and ride height.

| R | Reset car |
| Esc | Menu |
| M | Sound on / off |
| Space | Handbrake / drift |
| Q / E | Left / right indicator |
| H | Hazard lights |
| G | Cycle graphics (includes Potato for weak computers) |

## Multiplayer
Menu → Multiplayer → **Host a game**, then send the 5-letter code to your friends. They choose Multiplayer, type the code and press **Join**. Up to 5 players, including the host.

Set a username on the Multiplayer screen; it shows above your car and in the chat. To chat, press **Enter**, or tap **Chat** on a phone.

The connection is peer-to-peer through [PeerJS](https://peerjs.com) and its free public server. The host must keep the game open; if the host leaves, the room ends. AI traffic and the train run separately on each computer, so they are not in the same place for everyone. Some school or office networks block this kind of connection.

## Run locally
```bash
# any static server
python -m http.server 8000
# then open http://localhost:8000
```

Or just open the GitHub Pages link once enabled.

## Tech
- Three.js r160
- Procedural terrain, roads & scenery
- GLTF car / sign models
- Custom loading screen

Happy New Year 🎉
