<h1 align="center">BeamComp</h1>

<p align="center">
  <img src="docs/images/logo.png" alt="BeamComp logo" width="160">
</p>

**Turn BeamNG.drive's singleplayer time-trial races into real multiplayer races on your BeamMP
server.**

BeamNG ships hundreds of time-trial races, and every one of them is a solo affair against the clock.
BeamComp takes those same races and runs them for everyone on the server at once. An admin picks a
race, every player spawns on a starting grid with fresh cars and the track's own props and cones, and a
countdown holds the field. From the green light on you are racing each other, with checkpoints, live
position, and a standings board that updates while you drive.

Built for small groups on private servers who would rather race than free-roam.

This is an Early Access release: complete and playable, with a few known rough edges listed in
[CHANGELOG.md](CHANGELOG.md).

**BeamComp is developed with AI.**

BeamComp is free and open source. 

## What you get

![A field of cars lined up on a starting grid, waiting for the host to start, with the race setup panel open](docs/images/screenshot.jpg)

- **Real starting grids.** Cars line up in rows and columns, not in a heap on the spawn point. Grids
  are editable in-game and saved per race.
- **A synchronized start.** A countdown that locks every car, or an F1-style light sequence where the
  car is free and a jump start costs you time instead.
- **Live race information.** Next checkpoint, your position, your time, and the standings of everyone
  on track.
- **Qualifying**, if you want a grid order that was earned rather than drawn.
- **Drag races** on any race or on the game's three drag strips: a Christmas tree start, a timeslip after
  every run, and a knockout bracket over the whole field.
- **Your own tracks.** Build a track in game with the track editor, save it on the server and race it like
  any other race.
- **Championships and class-drop tournaments** across several races in one session.
- **AI opponents.** Up to 16, with difficulty presets, so a group of three still gets a full field.
- **Vehicle rules.** Everyone in the same car, everyone in a random car, or free choice within a power
  and weight limit.
- **In-race assists.** Recover and repair on a held key, on by default and switchable per race.

## Requirements

| | |
|---|---|
| Game | BeamNG.drive with the BeamMP client mod installed |
| Server | A BeamMP server you can put files on |
| Tested against | BeamNG.drive 0.40 |

## The three commands

**If you are just playing, there is nothing to install.** BeamMP hands you the client mod when you
join a server that runs BeamComp, and the race HUD appears on its own when a race starts. Everything
else happens in BeamComp's windows, and these three commands open them. When you join, BeamComp lists
the ones you can use in the chat.

`/raceui` opens the race panel. There you pick a race and set everything up: laps, direction, grid,
vehicle rules, AI, qualifying and the start mode, with an explanation on every field. On a server with
a password, this is also where you enter it.

`/keys` opens a window showing which keys your game has for repairing your car and for getting back to
the last checkpoint, on every device you have connected. Hold one of them while standing still. Click a
key in the window to bind a different one, or remove it.

`/name` sets the name everyone sees in the standings and the results, for example `/name Alex`.
Without it you race under your BeamMP name. It is worth it if you join as a guest, because a guest name
changes every time you start the game. Two to twenty characters, spaces allowed.

**Reset UI layout** in the gear menu of the `/keys` window and of the race panel puts every BeamComp
window back to the size and position it ships with. Once you move or resize a window, it keeps that
geometry for good, so this button is also how a size changed in an update reaches you.

Every chat command, including the ones for typing a whole race setup into the chat, is listed in
[COMMANDS.md](COMMANDS.md).

## If you run the server

### 1. Install

The download unpacks to five things:

```
README.md       this file
COMMANDS.md     every chat command
CHANGELOG.md    what is in this version, and what is known to be rough
LICENSE         the terms it comes under
Resources/      the mod itself
```

Copy `Resources` into your BeamMP server folder, merging it with the one already there. Afterwards
your server has:

```
<BeamMP-Server>/Resources/Client/BeamComp.zip     the mod players receive
<BeamMP-Server>/Resources/Server/BeamComp/        the plugin the server runs
```

Then restart the server. It prints `beamcomp` lines on startup; if you see none, the plugin did not
load.

You do not need to hand `BeamComp.zip` to anyone. BeamMP delivers it to every player who joins.

### 2. Raise `MaxCars`

**Skip this and most AI cars never appear.** BeamMP's `MaxCars`, in your server's `ServerConfig.toml`,
caps how many vehicles a single player may have synced. A race spawns all of its vehicles under the
race host: their own car, the track's prop and cone vehicles, and every AI car. If that adds up to more
than `MaxCars`, BeamMP silently deletes the rest, so only the first few AI ever appear.

Set it high enough for the worst case, for example **64**: one own car, about 40 props and 16 AI.

### 3. Decide who may start races

Starting and aborting races, saving and deleting grids and presets, and running the championship are
**admin-gated**. `Resources/Server/BeamComp/beamcomp.config.ini` offers two ways in, and they work side
by side:

```ini
# Any text you like.
racePassword = pick-something

# Race admins by BeamMP name, comma separated.
raceAdmins =
```

- **`racePassword`**: a player types `/raceui`, the race panel opens with a password box, and the right
  password makes them a race admin **until they leave the server**. Nothing is stored on the client, so
  it is entered once per session. Five wrong tries start a 60-second cooldown. Every attempt is logged
  with the player's name and never with what they typed.
- **`raceAdmins`**: a list of BeamMP names that are race admins without a password. A guest gets a new
  name every time they start the game, so list only players who log in to BeamMP.

> **With neither set, every connected player may start races, overwrite grids and run the
> championship.** That is the deliberate default so nothing breaks on an existing server, and the
> server prints a boxed warning at startup whenever it applies.

The settings file is read **once, at server start**. Change the password, then restart the server.

**Every setting is explained in the file itself.** Open it once and you have the whole picture. What
follows here is the same thing in short.

<details>
<summary>The rest of the settings file</summary>

`beamcomp.config.ini` is a plain `key = value` file, one setting per line:

```ini
# Lines starting with # are comments.
raceAdmins = Alice, Bob
racePassword = something-only-we-know
useClientName = true
showDriverNames = true
qualiRaceRespawnSettleSeconds = 35
```

- `useClientName`: whether players may pick the name everyone sees with `/name`. `false` always uses
  the BeamMP name.
- `showDriverNames`: whether a driver's name is drawn over their car. `false` removes every nametag in
  the session. The race's props never carry one either way. An admin can also switch it in the race
  panel's gear menu, and that change is written back into this file.
- `qualiRaceRespawnSettleSeconds`: seconds from the respawn after qualifying to the race countdown, from
  10 to 120. Raise it when players with slower computers are still loading their cars.
- A line that cannot be read is **skipped with a warning naming its line number**, and every other
  setting still applies. A typo costs you that one line, not the password three lines below it.
- A `#` (or `;`) starts a comment **only at the start of a line**. Mid-line it is an ordinary character,
  so a password may contain one.
- The value is everything after the **first** `=`, trimmed at both ends. A password may contain `=`, but
  cannot begin or end with a space. There is no quoting.
- An empty value means "not set", for every key.

</details>

### Car lists

`Resources/Server/BeamComp/beamcomp.carlists.ini` holds lists of cars you write by hand. In the race
panel, **Vehicle restrictions** then offers **Car list**: a whitelist lets only its cars race, a blacklist
every car except its own. It applies to random cars, to the cars players bring, and to the AI. A car that
is not allowed is swapped for one that is.

```ini
[Street cars]
mode = whitelist
pessima
covet
etk800:846_340_A
```

A model on its own means all of its versions, `model:version` just that one. `/cars` in chat shows the
models, `/cars <model>` the versions. The file is read again whenever the race panel or its Car list opens
and at every race start, so it needs no restart. A line that cannot be read is skipped with a warning naming
it.

### Updating

Copy the new `Resources` over the old one like a fresh install, but keep your own copies of four files
in `Resources/Server/BeamComp/`:

```
beamcomp.config.ini      your password and settings
beamcomp.carlists.ini    your car lists
beamcomp.grids.json      your grids
beamcomp.presets.json    your saved setups
```

Let the copy skip them, or put them back afterwards. Then restart the server.

## Running a race

Open the race panel with `/raceui`, pick a race and set it up. **Confirm & Build Grid** puts everyone on
the grid, and the field waits there until you press **Start Race**. Staging never ends by itself.

The panel checks the race and your settings before anything spawns, and tells you what is wrong instead
of starting something broken. While a race runs, **End & score** ends it and scores it as it stands, and
**Cancel race** throws it away and returns everyone to free roam. Setups can be saved under a name and
loaded again next time.

## Starting grids

**251 races come with a grid already built and assigned**, on the 13 maps that ship with races. You do
not have to do anything for those, they start on a proper grid out of the box. Every other race starts
on a sensible default layout until you build one for it.

**Edit…** next to the grid in the race panel opens the grid editor: rows and columns, spacing, where the
field sits relative to the start line, and how it is angled. You see the result on the track while you
edit it. Grids are saved by name, and one can be set as the default for a race, so it is used every
time that race is started. A grid holds a Forward, a Reverse and a Drag layout. A race run in reverse or as
a drag race without its own layout starts on a default one, and the race panel says that no custom grid
is set.

Grids live in `Resources/Server/BeamComp/beamcomp.grids.json`. Keep that file when you update and your
own grids stay. Grids added in a later version then do not reach your server; the changelog says when
new ones ship.

## Drag races

Any race runs as a drag race when you pick **Drag** as its Mode in the race panel. Hirochi Raceway, West
Coast USA and Gridmap also each have a drag strip, listed in the race panel like any other race. The panel
preselects Drag there, and a strip runs as a **Sprint** or **Circuit** too: the whole field starts together
on the stage line, a sprint finishes at the 1/4 mile line, a circuit turns there and comes back over the
stage line. A circuit or a reverse race on a strip needs **Force**, as on any track that is no loop or has
no reverse route.

Two cars stand side by side on the line and start on a Christmas tree: three ambers, then green 0.4
seconds later. Leaving before green is a red light and loses the run. On a strip the first car across the
1/4 mile wins, reaction time included. On any other race the run follows the route once, through every
checkpoint, to the race's own finish. On a circuit that is one lap.

With more drivers the race is a knockout bracket, players and AI alike, one heat after another. The
winner of a heat goes through and the others are out; an odd field gives some drivers a free pass to the
next round. **Seeding** in the race panel draws the first round at random, or gives everyone one timed pass
alone first so the fastest meet as late as possible. Drivers waiting for their heat sit in their own car
behind the start. The final placement follows the round each driver reached and scores in a championship.

A heat ends 15 seconds after its first car finishes, or when its time runs out: 45 seconds on a strip,
more on a long route. A car still out then ranks by how far it got. A run also ends where the car is when
it stands still for 5 seconds, or when it gains no ground for 30 seconds. The last 10 of those 30 seconds
count down on your screen, and the timeslip shows AFK for that run.

After every run the timeslip shows the reaction time, the marks the run passes (60 ft, 330 ft, 1/8 mile,
1000 ft, 1/4 mile, and the speed at 1/8 and 1/4) and, away from a strip, the finish time. It stays until
you close it or your own next heat comes up. Its arrows page through your own last five runs, and
**Timeslips** brings it back.

Without a saved Drag layout the heats line up two cars side by side on the start line, on a strip one car
per lane. To build your own, the grid editor has **Drag** beside Forward and Reverse. **Cars per heat**
sets how many cars run in each heat.

## Your own tracks

`/trackui` opens the track editor, for race admins, on the map you are on. A track is a row of gates. The
first gate is the start. A sprint finishes at the last gate, a circuit back at the start.

With **Place with: Mouse** you fly the free camera over the map. A click places a gate or selects one,
dragging moves it, and holding turns and widens it. Delete removes the selected gate, Ctrl+Z undoes, and
Enter places a gate at the cross in the middle of the screen. With **Place with: Car** each gate goes where
your car stands, on a button or on a key you set in the `/keys` window. Every gate can then be moved,
raised, turned and widened in fine steps.

**Save** stores the track on the server under its name. It then appears in the race panel's race list on
that map and races like any other race, for every player, including those who never opened the editor.
**Build grid…** opens the grid editor on it.

The AI race your tracks too. They take the road network where it reaches and drive straight from gate to
gate where it does not, or follow the line you drove while placing the gates from your car. The editor and
the race panel say which before the start.

Tracks live in `Resources/Server/BeamComp/beamcomp.tracks.json`. The download does not contain that file,
so an update never touches your tracks.

## When something looks wrong

- **Only the first few AI cars appear.** `MaxCars` is too low, see step 2 above.
- **An update has no effect in-game.** BeamMP can keep running the old client mod from its cache.
  Restart BeamNG completely.
- **The password stopped working after an update.** The update replaced `beamcomp.config.ini`. Put your
  copy back, or set the password again, and restart the server.
- **Everyone can start races.** Neither `racePassword` nor `raceAdmins` is set. The startup warning says
  so too.

## License

BeamComp is open source under the [MIT License](LICENSE). You may use it, change it, share it and build
on it, for any purpose. Keep the copyright notice and the license text with every copy. It comes with no
warranty.

BeamNG's own races, props and maps are not part of BeamComp and keep their own license. BeamComp reads
them from your game install.

## Credits

BeamComp is by Rene Knap.
