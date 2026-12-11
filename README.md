# Cormyr Field Atlas

An interactive campaign map of Cormyr circa 1353 DR. The viewer runs on GitHub Pages with top-down and tilted terrain, editable map entries, routes, and a shared field journal. Supabase manages authentication, the private cartography, and campaign records.

## Using the campaign

Open the Pages link and sign in with the email the DM invited. Players can save and edit their own markers, routes, and standalone notes. The DM can see each entry’s author and edit it. Changes refresh on returning to the atlas and approximately every 45 seconds while it is open.

Select a map symbol or search result, choose **Read entry**, then **Edit site and visibility**. Edit its name, type, symbol, category, and player-facing description. DM details have a separate save button. The original printed sheet stays available in the DM map key.

Use **Campaign → Manage players** to add a player to the campaign membership list. The DM administers email invitations through Supabase Auth. **Preview as player** shows the terrain and revealed entries a new player would see. Controls for each category apply across the party. Entries begin hidden. Reveal them individually or choose **Reveal sites by category**. A player’s journal is visible to its owner and the DM.

Use **Campaign → Artwork layers** to add a PNG, JPEG, or WebP, set its bounds and opacity, and decide whether players can see it. The position and size are percentages of the full north-up map. The artwork follows the terrain when tilted. Hide a layer locally in Cartography.

## Publishing or restoring the viewer

1. In GitHub, open **Settings → Pages**, choose **Deploy from a branch**, select **main** and **/docs**, then save.
2. The viewer starts with its connection settings blank. Add the HTTPS URL of the campaign API and its browser publishable key to `docs/config.js` when the API is ready for players.
3. Set the Supabase Auth site URL and allowed redirect URL to the full Pages URL, including the repository path and trailing slash. Configure SMTP and the invitation password screen before sending player invites.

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
