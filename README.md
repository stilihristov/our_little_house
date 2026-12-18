# Our Little House

Shmuland is a shared planner for two people. A Three.js house gives each list a room. Finishing a film adds a block to the living room, and a column in the garden grows with the age of the house.

![The house illuminated by a hanging lamp, with the movie screen on the left and a folded map in front](docs/house.png)

## Run locally

Use a current Node.js 24 release (24.22.1 or later) and a browser with WebGL. The server serves the JavaScript modules directly, so there is no frontend build step.

```sh
npm ci --ignore-scripts
cp .env.example .env
# Set PIN in .env to a private code or passphrase.
npm run dev
```

Open [localhost:3000](http://localhost:3000). A numeric PIN submits automatically. Press Enter for a passphrase. The first run creates `data/house.db` and loads eight sample films. Select **Lock** in the house view to sign out the current browser. Setting `SESSION_SECRET` keeps a development session valid across restarts. For a hashed PIN, see [authentication setup](docs/deployment.md#authentication).

## Explore the house

Click a room or press its number. Use **Q** and **E** to rotate, swipe sideways on touchscreens, and press **Escape** to return to the house.

| Key | Room | Try it |
| --- | --- | --- |
| 1 | Living room | Add a film, mark it as a favourite, then tick it off and check the Done filter. |
| 2 | Map room | Tap a spot and name it, search for a place, or import saved locations. |
| 3 | Bedroom | Collect date ideas and mark the ones you have tried. |
| 4 | Garden | Plan trips and see the shapes added by completed items across all rooms. |

For a quick demo, open the house in two windows. Change a list in one and watch the other update on its next refresh. Click the basin outside the house and press **Space** to settle a choice with a coin toss.

## How it works

The browser sends a small patch when you tick an item. Express checks the session and validates the fields. SQLite records the completion time and returns the updated row. The browser uses that row to redraw the list and update the 3D scene.

| Code | Responsibility |
| --- | --- |
| [server.js](server.js) and [src/config.js](src/config.js) | Validate environment settings, start the HTTP server and close SQLite on shutdown. |
| [src/app.js](src/app.js) and [src/auth.js](src/auth.js) | Assemble the Express routes, check the shared PIN and manage revocable device sessions. |
| [src/items.js](src/items.js) and [src/store.js](src/store.js) | Validate input, migrate existing databases and import map pins in transactions. |
| [public/app.js](public/app.js) and [public/lists.js](public/lists.js) | Synchronize state, filter lists and render controls. |
| [public/scene/](public/scene/) | Build the house, animate the lamp and dog, and project pointer positions into the scene. |
| [public/map.js](public/map.js) and [public/places.js](public/places.js) | Display Leaflet markers and read GeoJSON, KML and Google Maps CSV exports locally. |

### Design choices

- **One household per instance.** Both people share a PIN and have equal access to every list. One SQLite file stores the lists, session digests and recent sign-in failures. Run one instance with persistent storage.
- **Synchronization.** Visible tabs poll every five seconds, pausing while the add field has focus. With a 2,000-item limit, each refresh can fetch the full list. Concurrent edits to the same field use the last saved value.
- **Map privacy.** The browser parses imports locally and submits names and coordinates. Opening the map requests tiles from OpenStreetMap. Searches go through the server to Nominatim. Nearby distances are calculated in the browser.

## Checks

```sh
npm test
npm run format:check
```

The [tests](test/) use Node's test runner, isolated HTTP servers and temporary SQLite databases. They cover authentication, request validation, list changes, map imports and upgrades from the earlier schema. Run `npm run format` to apply the shared style. Vendored libraries are excluded.

See [deployment and configuration](docs/deployment.md) for Docker, Fly.io, backups and migration notes.

## Rhino model

[model/scene.json](model/scene.json) is a snapshot of the earlier house design. To rebuild that snapshot as Rhino solids and layers, install `rhino3dm` in a Python environment and run the exporter.

```sh
python -m pip install rhino3dm
python model/build3dm.py model/scene.json model/our-little-house.3dm
```

The browser loads Three.js, Leaflet, Archivo and Instrument Serif from [public/vendor](public/vendor/), alongside their license files.
