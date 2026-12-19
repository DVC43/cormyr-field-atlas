# Cormyr Field Atlas

An interactive campaign map of Cormyr circa 1353 DR. The viewer runs on GitHub Pages with a DM-managed artwork stack, an illustrated Map Key, a location reference, travel routes, and a shared field journal. Supabase manages authentication, the private cartography, and campaign records.

## Using the campaign

Players select their name on the atlas sign-in screen. A new player can enter by name or set a password. Anyone with the atlas URL can act as a player who chooses name-only access. Password-protected players enter their current password. The DM uses **DM or existing account**.

In **Campaign → Manage players**, add a username or open an existing player to set or clear their password or remove them. Removing a player keeps their journal entries under the original author. Players can read the party’s markers, routes and notes, and edit or delete their own entries. The DM can edit player entries. DM-authored journal entries stay private to the DM.

In **Campaign → Artwork layers**, add or replace a PNG, JPEG or WebP, adjust position, size, opacity and player visibility, change the stacking order, or delete a layer. Map B starts at the bottom and can be replaced, reordered, or deleted. The lowest visible layer provides the base for transparent artwork. The list shows the top layer first. Use **Back** to return within settings.

In **Cartography → Map Key**, the DM creates icon types and chooses optional fields for NPCs, taverns, inns, merchants and a location image. Choose **Place on map**, select a point, name the location and save it. Enable **Reveal to players** when the party discovers it. Reopen a location using its icon or **Map Reference**.

Players see key types used at revealed locations. They can read the official details and add a shared party note at each location. Only the author can change that note. DM-only details are stored separately. Active viewers refresh every 15 seconds and when returning to the tab.

Under **Campaign → Travel settings**, the DM can add, rename, or remove travel modes and set the normal hourly speed, land or water travel, pace options, and terrain costs. A cost of 2× gives half speed on that stretch. Roads and trails use their own costs. Overlapping ground cover and landforms use the higher cost. The initial terrain classifications and horseback rate are campaign defaults.

**Trace a route** offers the 2014 slow, normal and fast paces for modes that use them. The foot mode starts at 3 mph. An eight-hour day covers 18, 24 or 30 ordinary miles at slow, normal or fast pace. The daily planner prorates that allowance over the initial eight hours. Each additional hour uses the hourly rate and prompts for a Constitution save at its end. Resolve the saves and exhaustion at the table. Fixed-speed modes such as the default boat use their configured hourly speed. Saved routes keep the settings used to trace them. Routes saved before this update retain their original calculation.

**Delete location** in Map Reference removes a single placement. Its party notes move into the field journal under the original authors, and its reusable icon stays in the Map Key for the DM. Reference fields accept www., HTTP, and HTTPS addresses.

The route calculator uses the original Map B distance scale and terrain grid. Replacing or moving artwork does not recalibrate that grid. Elevation contours remain available as a visual overlay.

## Publishing or restoring the viewer

1. In GitHub, open **Settings → Pages**, choose **Deploy from a branch**, select **main** and **/docs**, then save.
2. The viewer reads the campaign API URL and its browser publishable key from `docs/config.js`. Update both values when moving to another Supabase deployment.
3. Set the Supabase Auth site URL and allowed redirect URL to the full Pages URL, including the repository path and trailing slash. Player account management uses the private NAS account service.

Install the campaign-management upgrade followed by the Map Key and Travel Settings upgrades on the NAS before publishing this viewer. The private Map Key package includes the current map preparation tool and setup guide.

For a fresh installation, import the original plate and create the DM membership and Auth account before applying the upgrade.

The self-hosted campaign database already contains the atlas schema and the original map. The files under `database/` and `tools/` are for restoring a fresh database. Keep map files, player records, DM notes and server credentials on the private server.

## Transferring an earlier browser journal

In the original Map B atlas, open the browser's developer console and run the following local download. It reads the journal on that origin. The download contains private notes and links.

```js
const journal = localStorage.getItem('cormyr-field-atlas.journal.map-b.v2');
if (!journal) throw new Error('No saved Map B journal in this browser.');
const link = document.createElement('a');
link.href = URL.createObjectURL(new Blob([journal], { type: 'application/json' }));
link.download = 'cormyr-journal.json';
link.click();
setTimeout(() => URL.revokeObjectURL(link.href), 1000);
```

In the new atlas, open **Campaign → Journal transfer** and select the downloaded JSON. Import it while signed in as the owner of those entries.

## Credits

The illustrated base map credits Adam Whitehead (2022). Forgotten Realms is a Wizards of the Coast setting. The viewer includes Supabase JS 2.120.0 and its accompanying license in `docs/vendor/`. Original map artwork, indexes, and campaign data are held privately.
