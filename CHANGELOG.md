# Changelog

## 0.11.0 Early Access (2026-12-10)

### New

- **Drag races.** Any race runs as a drag race when you pick **Drag** as its Mode, and the game's three drag
  strips on Hirochi Raceway, West Coast USA and Gridmap are races of their own. Each heat starts on a
  Christmas tree, every run gets a timeslip, and a knockout bracket runs through the whole field, players
  and AI alike. **Seeding** draws the first round at random or from one timed pass each. The grid editor
  has a **Drag** layout beside Forward and Reverse. A heat ends 15 seconds after its first car finishes,
  and a car that gains no ground for 30 seconds, after a crash for example, ends its run where it is,
  with the last 10 seconds counting down on screen. See "Drag races" in the README.
- **Build your own track.** `/trackui` opens the track editor. Fly the free camera over the map and click
  the gates into place, or drive and set them from your car. Gates can be dragged, turned and widened, and
  Ctrl+Z undoes. A track is saved on the server under a name and is raced like any other race, by every
  player, also by those who never opened the editor. The AI race it too: on the road network where one
  reaches, straight from gate to gate where none does. The editor and the race panel say which before the
  start.
- **Car lists.** `beamcomp.carlists.ini` holds whitelists and blacklists of cars you write by hand. Pick one
  under **Vehicle restrictions** and it applies to random cars, to the cars players bring and to the AI.
- **A Give up button** in the race HUD. The first click asks, the second gives up.
- Both race lists show each race's mode, its laps on a circuit, its checkpoints and its length under its
  name.
- The AI drive in the game's own racing mode, with the line values the game's missions take from the
  skill. **Racing mode** and **Off-road style** switch it per race.
- **Bind AI to the limit**: switch it off and the AI ignore the vehicle limit.
- `qualiRaceRespawnSettleSeconds` in `beamcomp.config.ini` sets how long the field waits after the
  respawn that follows qualifying, 35 seconds by default.
- A player who does not have a race installed is told so in the middle of the screen when the host's
  copy arrives.

### Changed

- **Confirm during staging only rebuilds the grid when the field would change.** Laps, assists, the start
  mode and the AI settings are applied to the waiting field in place, and Confirm is grey while nothing
  differs. Championship and tournament settings wait for Confirm like every other field.
- **A vehicle limit checks the car as it is**, at the start, after a car swap and after every parts or
  tuning change. A car over the limit gets its last setup that fitted back. From the countdown on, parts
  cannot be changed under a limit; tuning stays free and is checked.
- The weight a limit checks is the car with a full tank and nobody on board. 17 stock cars whose listed
  weight was more than 5 kg off are corrected.
- An AI whose car does not fit the limit gets the next fitting car of the same model, or of the models
  after it. The same setup always gives the same field.
- `order=pwr` sorts by the power of the car as it is, tuning included, instead of the power of its preset.
- Once every player is done and only AI are still out, the race ends 20 seconds later instead of after the full two minutes. A race
  that a championship or tournament scores keeps the full time.
- Both qualifying graces end 5 seconds after the last driver is done.
- The provisional standings show each standing driver's own AFK count.
- The AI lineup in the race panel lists the cars in grid order, so rolling one car changes only that one.
- All five BeamComp windows run on the game's own Vue interface. They look and work as before.
- No BeamComp window stays on your HUD layout past a session, which ends the red error boxes some players
  saw on joining.
- The race panel steps aside while the grid editor or the track editor is open and comes back when you
  close it.

### Fixed

- The AI no longer stop at a wall or drive off the track where a route point sat on the far end of its
  road, as on the Hirochi derby.
- A player who does not have a race installed now gets the whole race from the host, not only part of it.
  Two races on the same track no longer swap each other's barriers.
- During a race the vehicle selector's car buttons and the pause menu's vehicle tab are locked, and so are
  the AI modes for your own car. The AI opponents still drive.
- Changing your car's configuration in the pause after qualifying no longer leaves it loose going into the
  countdown.
- When the race host leaves, their AI leave the race with them, and the players race on.
- The provisional standings no longer flash up before the server has confirmed your finish.
- A fastest sector in qualifying turns purple every time, not only every second time.

### Known issues

- The right-hand buttons of the pause menu (Repair vehicle, Repair here, Recover to last road, Flip upright)
  still work during a race.
- The AI Control app, and a radial menu already open on its AI page when the race starts, can still hand
  your race car to the AI.
- The AI's **Rubberband** field has no effect. **Avoid cars** cannot be switched off in the race panel, only
  with `/race … aiavoid=off`.

### Not in this release

- Per-race statistics are still switched off.

## 0.10.0 Early Access (2026-10-27)

The first release. Everything here is new.

Early Access means it is complete and playable, and that a few rough edges are known and listed
below rather than hidden.

### Racing

- Any of BeamNG's time-trial races, run as a real multiplayer race for everyone on the server.
- Checkpoints, live position, live times, and a standings board that updates while you drive.
- A results screen on finish, and a free-roam window afterwards before everything is cleaned up.
- Laps, direction and sprint-or-circuit can be overridden per race.
  A point-to-point race forced into reverse lines up behind its finish, facing back along the route.
- `/dnf` to give up, `/results` to hide or show your own results card.
- **The race's props carry no name.** Every cone, hay bale, barrel and barrier the race spawns is
  nameless on every screen, not just the ones the host can see.
- Over the cars, each driver is shown under the name they picked with `/name`, or under their BeamMP
  name if they picked none, and an AI under the same name the standings give it.
  The host sees the AI names as well, and BeamMP's nametag key switches them with the others.

### Starting the field

- **Grids for 251 races are included and already assigned**, on the 13 maps that ship with races.
  Every other race starts on a sensible default layout.
- Parametric starting grids with rows, columns, spacing, distance behind the line and angle, edited
  in game with a live preview and saved by name.
  Opened from the setup panel, the grid editor starts in the direction the race is set to run, and
  says when you switch to the other one.
  A number typed into the grid editor applies on Enter, or by itself a moment after you stop typing.
  Each part of a grid has its own color in the editor and a line on the ground where it begins. A plan of the
  field seen from above can be dragged and zoomed with the mouse wheel; clicking a position in it edits that
  position's part and puts its number into **Breakpoint at P**.
- A grid can be set as the default for a race, so that race always starts on it.
- Large vehicles get the room they need; the field is placed on the ground it actually stands on.
  The Utah crawls Leap, Dried and Around line up facing the way they are driven, in the grid editor and in
  the race.
- A synchronized countdown that holds every car, or an F1-style light sequence where the car is free
  and a jump start costs time instead.

### Who you race

- AI opponents, up to 16, with easy / medium / hard presets and their own named drivers.
- Vehicle rules: everyone in the same car, everyone in a random car, or free choice inside a power and
  weight limit. The same car can be one you name, or simply the one you are sitting in when you start.
  A car that does not fit the limit is swapped for one that does.
- Qualifying, for a grid order that was driven rather than drawn.
  The AI lap until the qualifying clock runs out and stop as they finish their lap. On a track
  where one lap takes longer than the session, that is after the first one.
- Championships across several races, and a class-drop tournament that eliminates the back of the
  field each round.

### Running the server

- A setup panel (`/raceui`) with every option and an explanation on every field, and saved setups
  that can be reloaded.
  A setup or grid one admin saves or deletes shows up in every other admin's open panel straight away.
- The results screen offers a **Race setup** button to anyone who may open the panel, so the next race
  can be set up without typing `/raceui` again.
- Change a setting after **Confirm & Build Grid** and the setup panel says so and lights the button up:
  **Start Race** starts the grid as it was built.
- A grid editor (`/gridui`).
- Admin access by password or by BeamMP name, set in `beamcomp.config.ini`.
- `showDriverNames` decides whether names are drawn over the cars at all. It can be switched from the
  setup panel's gear menu while the server runs, and the change is written back into
  `beamcomp.config.ini`. The rest of the file, comments and password included, is left untouched.
- Players can pick the name everyone sees with `/name`. Without one they race under their BeamMP name.
  The setup panel marks players on a guest name and can remind them to pick one.
- Recover and repair as a held key during the race, on by default and switchable per race.
  A recovered car stands on its wheels at the checkpoint, following the slope of the road, instead of
  rolled onto its side or sunk into the surface.
  Pressing either key counts as being at the wheel: the "AFK in" count is gone at once and stays away
  while the key is held.
- On joining, every player gets one message naming the three commands they need: `/raceui`, `/name`
  and `/keys`. The `/raceui` line says how to get in where a password is set, and is left out where
  they could not get in at all.
- `/keys` opens a window showing which keys their own game has those two on, for every connected
  device, where they can also rebind or remove them. The setup panel can still send the key lines to everyone in
  chat.
  Picking a key the assist already has adds nothing, and the window says so.
- **Reset UI layout**: one button puts every BeamComp window back to the size and position it ships
  with. It sits in the gear menu of the setup panel and of the `/keys` window, so a player who is not
  an admin can reach it too. Worth knowing: a window you have ever moved keeps its own geometry from
  then on, so a size we change in an update only reaches you through this button.

### Known issues

- Changing your car's configuration during the pause after qualifying leaves it loose going into the
  race countdown.
- If the race host disconnects during staged qualifying while AI are in the field, those AI are left
  stranded in the rotation.

### Not in this release

- Per-race statistics are switched off: best times, track records and the post-race analysis
  overlay. They will come back once they work the way they should.
