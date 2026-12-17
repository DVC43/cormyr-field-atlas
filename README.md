# Cormyr Field Atlas

An interactive campaign map of Cormyr circa 1353 DR. The viewer runs on GitHub Pages with a north-up view of the Map B artwork, DM-managed artwork, travel routes, and a shared field journal. Supabase manages authentication, the private cartography, and campaign records.

## Using the campaign

Players select their name on the atlas sign-in screen. A new player can enter by name or set a password. Anyone with the atlas URL can act as a player who chooses name-only access. Password-protected players enter their current password. The DM uses **DM or existing account**.

In **Campaign → Manage players**, add a username or open an existing player to set or clear their password or remove them. Removing a player keeps their journal entries under the original author. Players can read the party’s markers, routes and notes, and edit or delete their own entries. The DM can edit player entries. DM-authored journal entries stay private to the DM.

In **Campaign → Artwork layers**, add a PNG, JPEG or WebP, adjust position, size, opacity and player visibility, change the stacking order, or delete a layer. The list shows the top layer first. Use **Back** to return within settings.

The printed sheet and key are available to the DM. Click open ground for biome and inferred elevation. Landform bands and elevation contours can be toggled independently.

## Publishing or restoring the viewer

1. In GitHub, open **Settings → Pages**, choose **Deploy from a branch**, select **main** and **/docs**, then save.
2. The viewer reads the campaign API URL and its browser publishable key from `docs/config.js`. Update both values when moving to another Supabase deployment.
3. Set the Supabase Auth site URL and allowed redirect URL to the full Pages URL, including the repository path and trailing slash. Player account management uses the private NAS account service.

Install the companion campaign-management upgrade on the NAS before publishing this viewer. The private QNAP package includes the setup guide and the updated map preparation tool.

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
