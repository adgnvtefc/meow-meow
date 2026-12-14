# meowmeow
# Non slop version:
watch a cat

to be desloppified

# Slop Version:
![The room in the late afternoon: the gray cat sitting on the rug by its yarn ball](preview.png)

**Live at https://adgnvtefc.github.io/meow-meow/**

A gray pixel cat who lives on the Mac Studio, in a little room. It eats, drinks, grooms, naps in the sunbeam or a cardboard box, watches birds from the windowsill, scratches the post, bats its yarn ball around, gets the zoomies, and sleeps most of the night. Nobody controls it. The page shows whoever visits what it's doing right now, and everyone sees the same thing.

## Waiting on you

1. **The designs I chose on my own:** see [Design decisions to review](#design-decisions-to-review). Its table lists the extras, each easy to drop.
2. **Link previews:** now that the page has its address, `og:image` can point at `https://adgnvtefc.github.io/meow-meow/preview.png`. Not set yet.
3. **catseye:** add `meowmeow` to its `sites.json` (and restart the collector), which needs a decision on monitor-hub's full home grid. And whether to log a `watched` event (see [Stats](#stats)).
4. **monitor-hub:** restart it to start checking meowmeow: `launchctl kickstart -k gui/$(id -u)/com.monitor-hub.server`.

## Run

```sh
npm run server   # the cat, http://127.0.0.1:8795, state in ~/.meowmeow
npm run site     # the page, http://localhost:4185
npm test
```

For testing, run a throwaway cat so the real one is never touched: `MEOWMEOW_HOME=$(mktemp -d) PORT=<port> npm run server`, then open `http://localhost:4185/?cat=<port>`.

Other ways to look at it:

- `?tour` plays a made-up run through every kind of act and every spot (not every pairing of the two: `spots.html` has those), about two and a half minutes, then it loops seamlessly, instead of the real cat. By day the cat waits on the windowsill until a bird crosses (birds keep the real clock), so its chattering always shows. `?tour&at=26.3` freezes it at that second; because of that wait, moments after the windowsill shift from one load to the next, unless you add `&hour=21` for a night tour (no birds, always 140 s).
- `?hour=21` shows the room at that hour of an equinox day, before any seasonal stretch: its light, the wall clock and the captions that go by the clock ("Waiting for breakfast"). The cat itself still follows the Mac.
- `?hour=21&month=7` shows a summer evening, with the moth at the lamp; `?hour=21&month=10` the glowing October pumpkin.
- `?calm` shows the room as someone with reduce motion turned on sees it.
- `?snow` or `?snow=0` makes it snow tonight or not, whatever the date. `?rain` or `?rain=0` makes it rain or not (`?rain=0.4` for a drizzle). `?month=4` shows the room as on the same day in that month (1–12; days after the 28th count as the 28th): its seasonal touches, weather, lights and daylight (summer time assumed April to October). `?lights` or `?lights=0` puts the December fairy lights up or not. `?moon=0.5` shows the moon at that phase (0 new, 0.25 first quarter, 0.5 full).
- `sheet.html` shows every pose of the cat, enlarged. `?scale=8` to zoom, `?only=walk,sleep` for just those poses.
- `spots.html` runs the real brain for a while and draws every thing the cat does in every place it does it (over 40 so far), in the room, for checking how poses sit on the furniture. `?hour=21` for evening light.

## Files

```
index.html, style.css   the page: the room, and a caption under it
app.js                  asks the cat what it's doing, then draws it on the Mac's clock
cat.js                  for an act and a moment: which pose, where, facing which way; the caption, speech (and where its
                        bubble goes, clear of the bird or moth it's chattering at) and the Today line's words
sprites.js              all of the cat's pixel art, as strings, and drawing a pose
room.js                 the room, drawn in code: furniture, window, sunbeam, day and night light
world.js                the room's layout (spots, floor, walking speed), the sun and the rain, and the timing both need
                        (jumps, pounces, bowl refills): shared by the cat and the page, which never loads the brain
tour.js                 the ?tour run
sheet.html              the pose sheet
spots.html              every thing the cat does, in every place it does it
preview.html            draws preview.png (the still at the top of this README); save over it after changing the art
favicon.svg             the tab icon: the cat's head, made by scripts/favicon.js from sprites.js
apple-touch-icon.png    the same head, 180 px, for an iPhone's Home Screen (made by the same script)
server/brain.js         the cat's mind: needs, time of day, choosing and planning what to do
server/server.js        the cat's process: keeps the plan going, saves it, answers the page
scripts/favicon.js      remakes both icons after a change to the head or the coat
launchd/                the LaunchAgent and its install script
test/                   tests: the brain, the server (in temp folders, deleted afterwards), and the page's drawing logic
```

## How the cat works

The cat has five needs, each 0 to 1: **hunger, thirst, tired, bored, messy**. They grow with time and with what it does (zoomies make it tired and thirsty; eating makes it messy, so it grooms after meals). Every so often it weighs its needs, the Mac's time of day and some chance, picks a goal, and plans the steps to get there: hop down from a perch, walk, jump up, then the goal itself. It avoids repeating itself.

Its day:

- **Night** (21:00–6:00): it mostly sleeps, usually in its bed, for 15–40 minutes at a time, waking for a minute or two in between for a drink, a snack or a wash, and between 2 and 4 a.m. for a couple of bursts of zoomies.
- **Day:** it naps for 3–9 minutes in the sunbeam, on the couch, in the bed, in the cardboard box, on the cat tree or on the windowsill, and the rest of the time loafs, sits, wanders (mostly onward the way it's facing, turning back at the end of the room), watches the window, grooms, eats and plays. Mornings and evenings bring more zoomies.
- **Rain:** it naps sooner and longer (5–12 minutes): about 35% of a rainy day asleep against 23% of a dry one.
- **Food:** the bowl is filled at 7:00 and 18:00 Mac time, and each meal eats about a fifth of it. When it's hungry and the bowl is empty it sometimes sits beside the bowl and meows ("Waiting for dinner"), and otherwise gives up for now. If dinner comes while it's waiting, it stops and eats.
- **Overall**, measured over four simulated weeks: about 51% asleep (95% of the night, a quarter of the day), 18% loafing, 9% at the window, and the rest spread over everything else, with about 120 short play bursts a day. The bowl runs low about 14% of the time: since it comes for breakfast straight away, it has usually finished the morning's food by 15:00, and waits by the bowl now and then in the hour before dinner (about 15–40 minutes a week).

The cat's numbers are at the top of `server/brain.js` (`GROWTH`, `EFFECTS`, `GOALS`); the room's (walking speeds, how long jumps and pounces take, the bowl and its refill hours, night hours, the sun) are in `world.js`.

An **act** is one step the page can draw on its own: `{ kind, start, end, x0, y0, x1, y1, dir, spot, seed, toy, food, fedAt }`. `toy` is where the yarn ball lies when the act ends; a `play` act also has `toy0`, where it was before the cat batted it, and `wall` if it bounced off the bed or the bowls on the way. `food` is how full the bowl is when the act ends (an `eat` act also has `food0`), and `fedAt` when it was last filled. The server always has at least a minute of acts planned and sends the next few, so the page animates smoothly between requests and only asks again shortly before they run out (or every 30 s; once a minute in a background tab). After each answer it keeps the act that just ended, so it knows how the cat got to where it is. If the plan runs out before the next answer arrives, the cat holds its last pose and caption. Kinds: `sit loaf sleep groom stretch yawn spin scratch eat beg drink watch walk run jump play` (`beg` is waiting by the empty bowl). The server owns this format; `world.js` lists the kinds.

The plan is saved to `~/.meowmeow/state.json` on every change. After a restart the cat carries on with its saved plan. If the Mac was off for a while, it starts again where it was, with its needs grown by the gap. A state file it can't use (unreadable, or with acts it doesn't recognise or can't plan from) is logged and ignored (the next save overwrites it), and the cat starts fresh, keeping today's tally if that part is sound. If the Mac's clock goes back more than a minute, the cat carries on from now, from where the act it was in began (on the floor if it was jumping up, the bowl as it was before a meal), rather than freezing until the clock catches up. A smaller step back leaves the plan as it is, and the page holds the cat where the plan starts until the clock reaches it. If planning ever throws, the server stays up and keeps sending the plan it has, and `/health` reports it, rather than crashing and restarting into the same state.

## API

| | |
|---|---|
| `GET /health` | `ok`, or `issues: can't save state: EACCES` (just the error's code: it's public, and the full message, which names the folder, goes to the log) / `issues: the cat has stopped planning (…)` |
| `GET /v1/cat` | `{ now, tz, summer, acts, today }`: the server's time (ms), the Mac's timezone (minutes east of UTC), 1 if its clock is on summer time (for the sun's hours), the current act (with its `needs`) and the next few, and today's tally `{ day, meals, sleepMs, zoomies, pounces }` (`sleepMs` includes the nap in progress). 429 past about 5 requests a second from one visitor (by the last `X-Forwarded-For` entry, which Funnel sets; never stored), or 40 served in all; a visitor's refused requests don't count toward the 40, so one can't lock the others out. |

Anyone may read it from any page (`Access-Control-Allow-Origin: *`): it's read-only and holds nothing private. Other methods than GET and HEAD get 405, and a request line that isn't a URL gets 400 rather than crashing the server.

## Always on

```sh
launchd/install.sh                                        # install / reinstall
launchctl kickstart -k gui/$(id -u)/com.hanmo.meowmeow    # restart after editing the server
launchctl bootout gui/$(id -u)/com.hanmo.meowmeow         # stop
```

Log: `~/.meowmeow/logs/server.log`. Listed in monitor-hub's `SERVICES` as "meowmeow".

## Port and data

- **Port:** `PORT`, default `8795`. `/health` answers `ok`.
- **Data:** `~/.meowmeow/state.json` (`MEOWMEOW_HOME` to move it), owner-only. Just the cat's plan, its last few goals and today's tally. Losing it only means the cat starts fresh on the rug.
- **Footprint:** about 57 MB of memory and no CPU at rest. Over a simulated month its memory stayed flat, the plan never held more than 26 acts, and the state file stayed under 8 KB (about 450 bytes during a night's sleep, when the plan is one act). The log (`~/.meowmeow/logs/server.log`) gets one line per start, plus a line for an error it hasn't reported yet, so it doesn't grow by itself.

## Public or tailnet

**Public**, through Tailscale Funnel at `https://hanmos-mac-studio.tail6c4683.ts.net/meowmeow` → 127.0.0.1:8795, because the page is public on GitHub Pages and everyone who visits watches the live cat. Set up with:

```sh
tailscale funnel --bg --set-path /meowmeow http://127.0.0.1:8795
```

If the Mac is off, the page shows the empty room and says the cat is away. It decides that only after three failed requests in a row (about four seconds), so a network blip or a phone waking up doesn't make the cat vanish, and a "busy" answer (429) is never counted. A request that gets no answer counts as failed after 8 seconds.

## Stats

The page loads catseye's script (site `meowmeow`) for page views. No events yet. Proposed, for you to decide: none from the cat itself (it has no users), and maybe `watched` with how many seconds someone kept the page open, to see whether people stay to watch.

## Design decisions to review

These were made while working on my own after you said to keep going. Each is easy to change.

**At a glance: the extras I added on my own**, beyond a cat doing things in a room. Any of them can go:

| Extra | Where it lives |
|---|---|
| Cardboard box (11% of the cat's time) | `box` in `world.js` `SPOTS`, its weights in `server/brain.js` `GOALS`, its drawing in `room.js` |
| Yarn ball and pouncing | `play` in `server/brain.js` `GOALS`, `drawToy` in `room.js` |
| Weather: rain and snow | `rainAt` and `snowyNight` in `world.js` |
| Seasons: blossoms, summer moth, October pumpkin, autumn leaf, December lights | `room.js` (`drawRoom`, `drawLight`) |
| Speech bubbles ("mew", "meow", "prr", "ek ek") | `speechAt` in `cat.js` |
| Wall clock showing the Mac's time | `clock` in `room.js` |
| Today line ("Today: 4 meals · …") | `showToday` in `app.js`, `#today` in `index.html` |
| Tab title that follows the cat | `showTitle` in `app.js` |
| Seasonal daylight (dark early in winter, light late in summer) | `sunTimes` and `skyHour` in `world.js`; to go back to fixed hours, make `skyHour` return `hour` |

The rest of this list is the detail.

- **Style:** the gray chibi from the pixel options you picked, about 22 pixels tall: big front-facing head, side-view body when walking, tabby stripes, pink ears and nose, cream-white muzzle, chest and paws. No mouth line on the resting face (a dark mouth made it look startled).
- **Room:** 160 × 96 pixels, warm beige walls, wood floor. Window with clouds by day (and a bird every 37 seconds), stars and a moon by night. Plant, cat tree with a rope-wrapped trunk (the scratching post) standing on the rug, shelf, green couch, floor lamp, rug, cat bed, food and water bowls, a cardboard box in the corner, and a round wall clock above the shelf showing the Mac's time, so visitors in other timezones can see why it's light or dark.
- **Light** follows the sun by the Mac's clock and date: sunrise, daylight with a sunbeam on the floor, an orange dusk and a dark blue night with the lamp glowing. The times move with the seasons, worked out for 40° north (a mid-northern latitude, no city named): in December it's dark by about 17:00, in June light until about 20:30. On a day with sunrise at 6:36 and sunset at 18:12 (around the equinoxes), it's full daylight 7:30–16:30 and night from 20:30; other days are stretched to fit (`skyHour` in `world.js`). The wall clock, meals and the cat's night's sleep stay on the clock. The page background turns dark at night too.
- **Where it goes:** perches it jumps to are the couch, the windowsill (it watches from behind, tail hanging over the edge) and the top of the cat tree. It sleeps in the bed facing right so it fits. It also hops into the cardboard box (a perch only 2 px up, so it hops in and out rather than walking through the side) to loaf, nap, sit or groom, always facing out into the room; the box's front hides all but its head and the tip of its tail. About 11% of its time is spent in the box, most of it napping.
- **Moves:** walking 14 px/s with a 4-step gait and a head bob, zoomies at 46 px/s (it speeds up over the first moment of a walk or run and slows to a stop at the end, still arriving on time, and its steps follow the distance covered, so its feet slow with it, fitted to whole strides so it arrives standing), jumps with a crouch, an arc and a landing crouch. Any change of facing turns round through a front view, after getting up if it does both. Blinks every few seconds, flicks its tail while sitting, slow-blinks while loafing (a contented cat's "I love you"), breathes while asleep with z's floating up, and now and then an ear twitches mid-breath as if dreaming. These little motions are timed so none flashes for a single frame (a test checks it).
- **Waking up:** after a long sleep on the floor it stretches, and often yawns, before anything else, facing away from a wall the stretch would reach into. On the couch it does too where the stretch fits on the seat without hanging over an arm (facing right from x 122, left only at x 114); otherwise it just gets up.
- **Little touches:** it kneads ("makes biscuits") before sleeping in its bed, and sprawls flat on its side to nap in the sunbeam. When a bird flies past while it's at the window, its ears flick and its tail lashes; everyone sees the same bird at the same moment. Turning round shows its front for a moment, and lying down or getting up passes through a crouch, so it never snaps between poses. If it would appear somewhere new all at once (you come back to the tab, or the Mac was away), it fades in there instead, with its speech bubble and sleepy Zs.
- **Yarn ball:** pink, on the floor between the bed and the bowls. When bored, the cat stalks it with a butt wiggle, pounces, and bats it 14–34 pixels away (bouncing back off the bed or the bowls, but stopping beyond the cat; a ball already against them is hooked back out past the cat into the room), then chases it for one to three rounds. Where the ball is carries over from act to act, so it stays wherever the cat left it.
- **Speech:** now and then a pixel speech bubble: "mew" while sitting, "meow" on reaching its food, "prr" during a content loaf's slow blink, and "ek ek" chattering at a passing bird (real cats do this), or at the summer moth as it comes to the lamp, if the cat is awake on the couch facing that way. The chatter's bubble never covers what it's chattering at: at the window it sits on the wall beside the cat's head, below the bird's path. Picked by each act's seed, so everyone sees the same one. A bubble is up about 1.2% of the time (measured over a December and a June week).
- **Seasons**, by the Mac's date: the plant flowers pink from March to May; on June to August evenings, once the lamp is on and it isn't raining, a moth circles the lampshade for 12 seconds out of every 30 (pale in the lamplight, a dark shape against the shade); in October a jack-o'-lantern sits on the shelf, its carved face glowing after dark; in October and November a leaf drifts down past the window now and then by day; in December fairy lights hang in two loops under the shelf, twinkling and glowing after dark.
- **Sunbeam** slides slowly across the floor from right to left through the day (8:00–16:30 on an equinox day, shorter in winter and longer in summer; fading in and out over the first and last half hour), always covering the cat's sunbeam nap spot, with dust motes drifting and glinting in it. A sunbeam nap only starts when it will end in full sun, so the cat never naps "in a sunbeam" on bare floor.
- **Moon:** shows its real phase.
- **Weather**, picked from the date so everyone sees the same, and decided in `world.js` so the brain and the page agree:
  - Snow on about one winter night in three (December to February): it falls past the window after dark and lies on the outside sill until noon. No moon then, and a cat at the window is "Watching the snow fall".
  - Rain on about one day in five from March to November (never on a morning still snowy from February): one shower of 2–5 hours (cut short at midnight), starting between 6:00 and 20:00 (on 1 March after a snowy night, at noon), coming on and clearing over 10 minutes. The sky goes gray, streaks fall and drops slide down the glass, the room dims a little, and there's no sunbeam. The cat naps sooner and longer (see How the cat works), and at the window it's "Watching the rain".
- **Captions** are worded a few ways for each thing (e.g. "Eating", "Having a snack", "Crunching some kibble"), chosen per act so they don't flicker. At the window they follow the sky: "Watching the sunrise" and "Watching the sunset" while the sky glows (by the date's sun), the snow or the rain.
- **Reduce motion:** if a visitor's device is set to reduce motion, the background holds still: rain, snow, clouds, dust and twinkling stop, at a moment with every cloud in the window. The cat still moves (it's the point), and so do the brief things that pass by: the bird, a leaf, the moth.
- **Screen readers:** the room is an image described by the caption. The caption doesn't announce itself, because it changes every few seconds and would be read out nonstop.
- **Food bowl:** a little heap of kibble that shrinks as the cat eats and is refilled at 7:00 and 18:00 (the page shows it full on the hour, even if the cat is napping and won't notice for a while). An awake cat comes for the fresh food within a minute or so (a napping one sleeps on); if it isn't hungry it just has a taste. The trade-off: the morning's food is usually gone by 15:00. A slightly smaller portion (`BOWL.perMeal` 0.19 instead of 0.21, in `world.js`) would make it last until dinner, but then the cat never waits by the bowl. While waiting beside an empty bowl, most often in the hour before dinner, the cat swishes its tail and meows every few seconds.
- **Tab icon:** the cat's head, drawn from the same sprite. **Tab title** says what the cat is doing ("Asleep on top of the cat tree · meowmeow"), kept current every few seconds even in a background tab. A hidden tab asks the Mac at most once a minute, just enough to keep the title right. **Home Screen:** on an iPhone it can be added to the Home Screen as "meowmeow" (not the changing title) with the same cat-head icon, and opens full screen without Safari's bar (checked in the simulator).
- **Today line:** under the caption, a small tally of the cat's day so far by the Mac's date, e.g. "Today: 4 meals · 2 h 10 min asleep · 1 burst of zoomies · 12 pounces", counted by the server as acts finish and reset at midnight; a nap in progress counts toward the time asleep so far. A sleep across midnight counts only its part after; acts that finished while the Mac was asleep still count; running after the yarn ball counts as pounces, not zoomies. Hidden until there's something to say.
- **Share link:** a title and description for link previews. `preview.png` is ready for a preview image; `og:image` isn't set yet. The phone's browser bar turns dark at night with the page.
- **Caption:** one plain line, e.g. "Napping in a sunbeam · 4 min" or "Heading for the food bowl", and a note: "A cat who lives on a Mac. It does whatever it wants."
- **The cardboard box** in the bottom-right corner, added while working on my own: a classic cat spot, and the floor there was empty. It takes about 11% of the cat's time, mostly from naps elsewhere. Easy to remove: the `box` spot in `world.js`, its weights in `server/brain.js`, and its drawing in `room.js`.
- **No name** for the cat yet. The captions don't need one; "the cat" appears only in the page's loading and away messages and its no-JavaScript note.
- **Pixel scaling:** whole device pixels only, so every pixel is crisp and the same size. On a 375-wide phone the room is 320 px wide.

## Exceptions and flags

- **Deployed on GitHub Pages** from the `main` branch of the public repo `meow-meow`, at https://adgnvtefc.github.io/meow-meow/. Pushing to `main` updates the page; the server on the Mac is separate and needs its own restart after server changes. The page calls the Funnel URL above.
- **Not in catseye's `sites.json` yet**, so catseye rejects its page views with a 400 (harmless: the page works the same). Adding it means restarting the collector, and monitor-hub's home grid (3 × 2) is already full with 5 sites + Services, so a meowmeow tile needs a layout decision first.
- **monitor-hub needs a restart** to start checking meowmeow: `launchctl kickstart -k gui/$(id -u)/com.monitor-hub.server`. The line is added to its `SERVICES`.
- **The server's source is published by GitHub Pages** along with the page (like loveletter and portfolio). No secrets or data are in it.
- **To check on 12 December:** on its first night (11 December) the live tally showed 173 minutes asleep by 4:53. The cat only came into being at about 1:06 a.m. (when this was built), so that's about 76% of its time, against 93–97% for a new cat started at 1:06 in 30 simulated runs. Not explained yet; the likeliest cause is that the brain it planned with was being changed throughout those hours (early versions slept much less), but that isn't proven. A simulated night with restarts every 20 minutes still tallies 97%, so restarts don't lose sleep from the count. The next night's `today.sleepMs` (from `/v1/cat`) should show about 95% asleep; if not, it's worth looking into.
- **No backup of `state.json`.** It doesn't matter much: a lost plan just means the cat starts fresh.
- **The page redraws about 30 times a second** while it's open, and at the screen's full rate while the cat runs, jumps or pounces (0.1–0.2 ms of work a frame). It stops while the tab is hidden.
