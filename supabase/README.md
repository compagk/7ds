# Campaign platform: database setup

The site is static (GitHub Pages). Everything that must be private or trusted lives in Supabase:
row-level security on every table, server-side functions for anything that changes several rows,
and storage policies for files.

## First-time setup (Supabase dashboard)

1. **SQL Editor**: run the migrations in order. Each is safe to run again.
   - `migrations/20261220000000_characters.sql` (already live; included for completeness)
   - `migrations/20261221000000_campaign_platform.sql`
   - `migrations/20261221010000_library.sql`
   - `migrations/20261221020000_tabletop.sql` (virtual tabletop; run it after library.sql, and again if you
     ever re-run library.sql, because it extends the library's file rule)
   - `migrations/20261221030000_lock_trigger_functions.sql` (run after the others, and again after re-running any
     earlier migration)
   - `migrations/20261221040000_tabletop_crop.sql` (showing part of a handout; again after re-running tabletop.sql)
   - `migrations/20261221050000_board_crop.sql` (showing players part of a board's map)
   - `migrations/20261221060000_rotation.sql` (turning board maps and handout pictures)
   - `migrations/20261221080000_vtt3d.sql` (3D tabletop: model library, scenery, models on tokens)
   - `migrations/20261221090000_vtt3d_grants.sql` (table access for the 3D tabletop tables)
   - `migrations/20261222010000_vtt_props_lock_solid.sql` (lock and solid settings for placed scenery)
   - `migrations/20261222020000_vtt_props_grid.sql` (grid on top setting for placed scenery)
   - `migrations/20261222030000_vtt_props_link.sql` (link placed scenery to another board)
   - `migrations/20261222080000_homebrew.sql` (homebrew items and abilities, and handing them to characters)
   - `migrations/20261223150000_session_invites.sql` (lets a DM address calendar invitations to their players)
   - `migrations/20261223160000_bug_reports.sql` (players' bug reports, and the administrator's replies)
   - `migrations/20261223220000_dm_add.sql` (adding people to a private conversation you started; after dm_delete.sql)
   - `migrations/20261224030000_sea.sql` (ships at sea on the tabletop: the shared state of a ship battle, the DM's numbers, and players' choices)
   - `migrations/20261225200000_library_access.sql` (GM books and adventures only for administrators and people they let in;
     the last word on who may read the library, so run it again after re-running library.sql or tabletop.sql)
   - `migrations/20261226000000_rulesets.sql` (character rules a GM uploads, and who may read them. Until it is run, uploaded rules stay on the GM's device)
   - `migrations/20261226100000_figures.sql` (players' own figures for the 3D table, made on the character sheet, and their private file space)
   - `migrations/20261226200000_token_label.sql` (a token may show as a floating label only, chosen per token)
   - `migrations/20261226210000_item_pictures.sql` (players may open the picture of an item they were given; until it runs, cards on their sheets show a stand-in)
   - `migrations/20261227050000_creature_pictures.sql` (the same for the pictures of creatures and people given as companions; after item_pictures.sql)
   - `migrations/20261227070000_card_hands.sql` (cards the DM hands to players, who add them to their sheet themselves; after creature_pictures.sql. **Run it before the site's scripts that use it go live**: the site listens to its table, and listening to a missing one stops all live updates)
   - `migrations/20261227180000_shared_models.sql` (every GM may use the 3D models of the administrator's campaigns;
     the last word on who may open a file, so run it again after re-running any earlier migration that sets `can_read_file`)
2. **Authentication → URL configuration**: Site URL `https://compagk.github.io/7ds/`, and add
   `https://compagk.github.io/7ds/**` to the redirect URLs (sign-up confirmation and password reset).
3. **Make yourself the platform administrator** (SQL Editor, with your own sign-in email):
   `insert into public.platform_admins (user_id) select id from auth.users where email = 'you@example.com';`
4. On the site, open **Profile → Open administration** and install the library: the `.json` bundles,
   then the `images` folder, then the web-sized PDFs (one per book).

## Tests

Against a local stack (`supabase start`, then apply the migrations):

```
cd tests && npm install
SB_KEY=<local publishable key> npm test                       # permissions with 2 DMs and 3 players
SB_KEY=... NODE_PATH=$(npm root -g) node e2e.mjs                # browser walkthrough
SB_KEY=... NODE_PATH=$(npm root -g) node play-e2e.mjs           # a fight at the tabletop, files kept on the device
SB_KEY=... NODE_PATH=$(npm root -g) node guided-e2e.mjs         # the guided run: steps, pause, detours, fights sized for the party
SB_KEY=... ADMIN_SQL=... NODE_PATH=$(npm root -g) node edit-guide-e2e.mjs  # changing the guide where it is read, adding things to it
SB_KEY=... NODE_PATH=$(npm root -g) node screen-e2e.mjs         # the GM screen in its own window
SB_KEY=... NODE_PATH=$(npm root -g) node homebrew-e2e.mjs       # homebrew, from the DM's page to a player's sheet
SB_KEY=... NODE_PATH=$(npm root -g) node delete-e2e.mjs         # deleting characters and campaigns, bringing characters back, who may
SB_KEY=... NODE_PATH=$(npm root -g) node itemcard-e2e.mjs       # item cards and their pictures, and who may open them
SB_KEY=... ADMIN_SQL="psql -q ..." NODE_PATH=$(npm root -g) node cards-e2e.mjs   # cards handed to players, a scene's cards, random loot
SB_KEY=... NODE_PATH=$(npm root -g) node invites-e2e.mjs        # inviting players to a session
SB_KEY=... NODE_PATH=$(npm root -g) node online-e2e.mjs         # who is online: the dots in the chats
SB_KEY=... ADMIN_SQL=... NODE_PATH=$(npm root -g) node chatplus-e2e.mjs  # typing, arrivals, last here, searching the chats
SB_KEY=... NODE_PATH=$(npm root -g) node refs-e2e.mjs           # links on page numbers and handout names
SB_KEY=... NODE_PATH=$(npm root -g) node handouts-e2e.mjs       # uploading handouts while pictures load, sharing them with players
SB_KEY=... NODE_PATH=$(npm root -g) node nav-e2e.mjs            # links between quests, scenes and people, Back and Find
SB_KEY=... NODE_PATH=$(npm root -g) node ask-e2e.mjs            # right-click "Ask GM assist" (ASSISTANT=<its site folder> also checks the paste)
SB_KEY=... NODE_PATH=$(npm root -g) node rewards-e2e.mjs        # Award rewards: the item list, the sheets, and items made by the assistant (ASSISTANT= as above)
SB_KEY=... ADMIN_SQL='docker exec -i <db container> psql -U postgres' NODE_PATH=$(npm root -g) node bugs-e2e.mjs  # bug reports, from a player to the administrator
SB_KEY=... NODE_PATH=$(npm root -g) node journal-e2e.mjs        # the journal: private entries, approval, recaps, search
SB_KEY=... NODE_PATH=$(npm root -g) node sound-e2e.mjs          # the soundboard, for the DM and for players who listen in
SB_KEY=... NODE_PATH=$(npm root -g) node look-e2e.mjs           # a campaign's colors: preview, saving, players, the main pages
SB_KEY=... NODE_PATH=$(npm root -g) node chat-e2e.mjs           # private chats: adding people, the message box
SB_KEY=... NODE_PATH=$(npm root -g) node erase-e2e.mjs          # the DM erases chat messages and clears the recent rolls
SB_KEY=... NODE_PATH=$(npm root -g) node sea-e2e.mjs            # ships at sea on the tabletop: placing ships, directing a battle (MODELS=<folder of .glb files> for real ships)
SB_KEY=... NODE_PATH=$(npm root -g) node reader-e2e.mjs         # the reading window, and who may open the books (owner, player, another DM, visitor)
SB_KEY=... NODE_PATH=$(npm root -g) node characters-e2e.mjs     # characters for other games: uploaded rules, building, playing, the GM's pages
SB_KEY=... NODE_PATH=$(npm root -g) node update-e2e.mjs         # the site is updated while people have it open
SB_KEY=... NODE_PATH=$(npm root -g) node figure-e2e.mjs         # players' own figures: picture or model, on the table, who may see them
SB_KEY=... ADMIN_SQL="psql -q ..." NODE_PATH=$(npm root -g) node lent-e2e.mjs    # the administrator's 3D models in another GM's campaign, and who may open them
SB_KEY=... NODE_PATH=$(npm root -g) node labels-e2e.mjs         # floating labels: places without a token, the DM's choice per token
SB_KEY=... NODE_PATH=$(npm root -g) node undo-e2e.mjs           # Ctrl+Z on the tabletop, for the DM and a player (undo.test.mjs checks the list behind it, no server)
SB_KEY=... NODE_PATH=$(npm root -g) node rightclick-e2e.mjs     # the browser's own right-click menu stays away from the tabletop
node --test characters.test.mjs                                # every class of every built-in game, sums, documents (needs nothing else)
node --test dice.test.mjs                                      # how dice are thrown, and that they land on the wanted number (needs nothing else)
node --test refscan.test.mjs                                   # what counts as a page number (needs nothing else)
node --test brewsort.test.mjs                                  # sorting a document into homebrew (needs nothing else)
node cardmodel.test.mjs                                        # what cards are made of, and the odds of random loot (needs nothing else)
node --test look.test.mjs                                      # campaign colors: whatever is picked can be read (needs nothing else)
node --test screengrid.test.mjs                                # where its cards go (needs nothing else)
SB_KEY=... LIB=<library-out> NODE_PATH=$(npm root -g) node library-e2e.mjs
SB_KEY=... LIB=<folder with the adventure bundles> IMGS=<images folder> NODE_PATH=$(npm root -g) node vtt-e2e.mjs
```
