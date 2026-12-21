# Cormyr Field Atlas

An interactive campaign map of Cormyr circa 1353 DR. The viewer runs on GitHub Pages with a DM-managed artwork stack, a DM Map Key, a player symbol reference, travel routes, and a shared field journal. Supabase manages authentication, the private cartography, and campaign records.

## Using the campaign

On the sign-in screen, choose a name under **Select User** and use **Enter Atlas**. Select **Dungeon Master** to use the DM password. A new player may set a password or enter by name. Returning name-only players can enter immediately. Anyone with the atlas URL can act as a name-only player. Protected accounts use their current password. Older players registered with an email address can select their assigned **Player** label. If the directory is unavailable, **Retry user list** reloads it.

DM campaign controls are in the left sidebar, in a two-column grid under **Campaign**. Use **Preview as player** to check the party view and **Return to DM view** to resume editing. Both roles use **Sign out** in the header and confirm before leaving.

In **Campaign → Manage players**, add a username or open an existing player to set or clear their password or remove them. Removing a player keeps their journal entries under the original author. Players can read the party’s markers, routes and notes, and edit or delete their own entries. The DM can edit player entries. DM-authored journal entries stay private to the DM.

In **Campaign → Map Layers**, add or replace a PNG, JPEG or WebP, adjust position, size, opacity and player visibility, change the stacking order, or delete a layer. Map B starts at the bottom and can be replaced, reordered, or deleted. The lowest visible layer provides the base for transparent artwork. The list shows the top layer first. Use **Back** to return within settings.

In **Cartography → Map Key**, the DM creates icon types and chooses optional fields for NPCs, taverns, inns, merchants and a location image. The type supplies default fields. Under **Edit location**, enable or disable NPCs, taverns, inns, merchants, or a location image for that placement. Turning a field off preserves its saved contents for later. Select **Use Map Key defaults** to inherit later type changes again. Choose **Place on map**, select a point, name the location and save it. Enable **Reveal to players** when the party discovers it. Reopen a location using its icon or **Map Key → Placed locations**, which also lists hidden placements. In **Edit key entry**, **Delete key type** removes that type and every one of its placements. The confirmation shows how many locations this affects. Party notes move to the field journal under their original authors.

Players open **Cartography → Map Reference** for a read-only legend. Each type with a currently revealed location appears once with its icon, label, and description. Placed icons grow from 28 pixels at overview zoom to 56 pixels at 4×. Clicking an icon on the map opens that specific location’s details and shared party notes. Only the author can change that note. DM-only details are stored separately. Active viewers refresh every 15 seconds and when returning to the tab.

Under **Campaign → Travel settings**, the DM can add, rename, or remove travel modes and set the normal hourly speed, land or water travel, pace options, and terrain costs. A cost of 2× gives half speed on that stretch. Roads and trails use their own costs. Undefined terrain uses the Open lowland cost.

In **Trace a route**, click the map to set points. Press **Esc** to finish tracing, then name and save the route. The planner offers the 2014 slow, normal and fast paces for modes that use them. The foot mode starts at 3 mph. An eight-hour day covers 18, 24 or 30 ordinary miles at slow, normal or fast pace. The daily planner prorates that allowance over the initial eight hours. Each additional hour uses the hourly rate and prompts for a Constitution save at its end. Resolve the saves and exhaustion at the table. Fixed-speed modes such as the default boat use their configured hourly speed. Saved routes recalculate from the current campaign scale and terrain when viewed. They keep their chosen pace and extra hours. A removed travel mode falls back to its saved settings, and older routes with a manually entered speed keep that speed.

**Campaign → Cartography** lets the DM draw named kingdom (solid) and independent city-state (dashed) boundaries and choose their colors. Save a separate outline for an enclave. **Add map label** places curved Cormorant Garamond lettering above the other map layers. Set the text, color, opacity, size, letter spacing, curvature, and rotation, then choose its map position. Letter spacing is a percentage of the font size. Zero keeps the original spacing. Click a saved territory or label in Cartography to edit or delete it. Both layers are visible to the party and can be toggled in Map Layers. Route estimates use terrain and rivers independently of these layers.

**Delete location** in a location’s DM details removes a single placement. Its party notes move into the field journal under the original authors, and its reusable icon stays in the Map Key for the DM. Reference fields accept www., HTTP, and HTTPS addresses.

**Campaign → Map setup** shows the base layer and controls distance scale and zoom. **Campaign → Terrain Setup** manages terrain areas and rivers for the entire atlas. Replacing, moving, hiding, or resizing artwork preserves the campaign setup.

- **Terrain types.** Open **Terrain Setup → Manage terrain types** to add a land type, rename a type, or mark land difficult. The area picker shows ordinary (1×), difficult (2×), or water next to each name. In **Travel settings**, leave a cost blank to inherit the type default or enter a number to override it for that mode. Existing costs that differ from the original defaults are preserved as overrides.
- **Delete a terrain type.** Open its editor and choose **Delete terrain type**. Review the named areas and confirm to remove them along with travel-mode overrides for that type. Saved routes retain their waypoints and use the remaining overlapping area or the unpainted-ground default. Removing the original unpainted-ground or river-water type sets that fallback to 1×, including if you previously renamed it. New types get fresh identities even when they reuse a name.
- **Terrain areas.** Choose **Draw terrain area**, name it, choose a terrain type, then click around its boundary and save. Click an area’s name to edit, redraw, or delete it. Where areas overlap, the last area listed takes priority. **Clear terrain areas** returns the areas to open land.
- **Rivers.** Choose **Draw river**, enter its name and bank-to-bank width in feet, then draw its centerline through the bends. Use **Add crossing** to place a bridge, ford, or ferry on the river and enter its delay in minutes. Choose **Use crossing**, then **Save river**. Click a river’s name to edit or delete it. When redrawing, check the crossing positions before saving.
- **River routes.** With a water travel mode, select a river and choose **Follow river**, then click the boarding and landing points in either order. The route includes the bends between them. On land, draw from one bank to the other through a marked crossing square. A straight leg picks up the bridge, ford, or ferry delay even when neither waypoint sits on the crossing. Waiting uses part of the travel day. Only time spent traveling counts toward forced-march saves. An unmarked crossing flags a DM ruling and leaves its delay out of the estimate. Saved routes keep their waypoints and use the current river geometry and delays.
- **Distance scale.** Choose **Calibrate with two points**, click two landmarks or the ends of a scale bar, enter their known distance in miles, and save. The scale bar, journal distances, and route estimates update. **Clear scale** leaves the route paths available until you calibrate again.
- **Zoom limits.** Set the minimum and maximum as multiples of the zoom that fits the map canvas. Equal values lock the zoom. Both DM and player views use these limits.

Markers, borders, and map labels share the preset swatches, custom hex field, **Save color**, and **Cancel**. Hover over a visible Field Journal marker to read its name. Click a placed Map Key icon to open its location details.

## Publishing or restoring the viewer

1. In GitHub, open **Settings → Pages**, choose **Deploy from a branch**, select **main** and **/docs**, then save.
2. The viewer reads the campaign API URL and its browser publishable key from `docs/config.js`. Update both values when moving to another Supabase deployment.
3. Set the Supabase Auth site URL and allowed redirect URL to the full Pages URL, including the repository path and trailing slash. Player account management uses the private NAS account service.

Install the campaign-management upgrade followed by the Map Key, Travel Settings, Map Controls, Key Reference, and Session Tools upgrades on the NAS before publishing this viewer. Install River Travel after Map Controls, followed by Cartography Setup, Terrain Types, and Terrain Deletion. The private Map Key package includes the current map preparation tool and setup guide.

For a fresh installation, import the original plate and create the DM membership and Auth account before applying the upgrade.

The self-hosted campaign database already contains the atlas schema and the original map. The files under `database/` and `tools/` are for restoring a fresh database. Keep map files, player records, DM notes and server credentials on the private server.

## Credits

Select the gold-bordered Purple Dragon crest supplied for this campaign to open the full-size image. Use the close button or Escape to return to the atlas. The illustrated base map credits Adam Whitehead (2022). Forgotten Realms is a Wizards of the Coast setting. The map lettering uses Cormorant Garamond under the SIL Open Font License (see docs/assets/Cormorant-Garamond-LICENSE.txt). The viewer includes Supabase JS 2.120.0 and its accompanying license in `docs/vendor/`. Original map artwork, indexes, and campaign data are held privately.
