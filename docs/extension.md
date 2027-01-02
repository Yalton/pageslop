# Pageslop Autoclose (Firefox extension)

The Firefox extension in `extension/`, **Pageslop Autoclose**, closes idle tabs and saves them to the **To Revisit** inbox of your Pageslop instance. A tab is closed only after the server confirms it saved that URL. If the server is unreachable, nothing closes and the toolbar badge shows a red `!`.

## Connect it

1. In Pageslop, open **Settings -> Browser extension**, enter a name such as "Firefox laptop", and create a token. Copy it right away: the token is shown only once. Revoke it from the same card at any time.
2. Install [Pageslop Autoclose from addons.mozilla.org](https://addons.mozilla.org/en-US/firefox/addon/pageslop-autoclose/), open its **Options** page, and enter your server URL (for example `https://links.example.com`) and the token.
3. Click **Test connection**. Firefox asks for permission to access your server; grant it. You should see a check mark with your account email.
4. Set the idle hours (default `6`), the maximum number of open tabs (default `25`), and any domains that must never close, then enable **Auto-close idle tabs** and save. Use **Preview next sweep** to see what would close.

## How sweeps and tab protection work

Pinned, active, audible, and private-window tabs, kept tabs, non-HTTP(S) pages, and your Pageslop server's own pages are never closed.

To keep a tab open regardless of idle time, right-click it and tick **Keep tab (never auto-close)**. With several tabs selected, the click applies to all of them. A kept tab stays kept across browser restarts, and so does a duplicated tab or a closed tab you reopen. The extension also remembers kept pages by URL, so a tab reopened by a session manager add-on is kept again, and any other tab on the same page counts as kept. Untick the box to forget a page. A kept page that no open tab has shown for 30 days is forgotten. Kept tabs do not count toward the open-tab maximum.

Sweeps run every 5 minutes. The toolbar popup can also stash idle tabs on demand, stash the current tab, pause auto-close for an hour, or exclude the current domain. Stashed items you do not act on are auto-archived after `STASH_EXPIRE_DAYS` days (default `14`); nothing is deleted.

### Browser support and permissions

- Requires Firefox 140+ on desktop or Firefox 142+ on Android.
- Talks only to the server URL you configure, and requests host permission for that server's host alone (all ports, because Firefox does not honour a permission limited to one port).

## Load it for development

```bash
npm run ext:run    # launches a temporary Firefox profile with the extension loaded
npm run ext:lint   # web-ext lint
npm run ext:build  # zip in web-ext-artifacts/
```

You can also load it into your regular Firefox via `about:debugging` -> **This Firefox** -> **Load Temporary Add-on...** by selecting `extension/manifest.json`. Temporary add-ons are removed when Firefox restarts.

## Sign your own build

Most people should install the [published add-on](https://addons.mozilla.org/en-US/firefox/addon/pageslop-autoclose/). To run a modified build permanently, sign it yourself: release Firefox only installs signed add-ons permanently.

Signing is free on [addons.mozilla.org](https://addons.mozilla.org/developers/) as an **unlisted** add-on, which is not shown publicly. Add-on IDs are unique on AMO, so first change `browser_specific_settings.gecko.id` in `extension/manifest.json` to an ID of your own, such as `tab-stash@example.com`. Then either upload the zip from `npm run ext:build`, or sign from the command line with your AMO API credentials:

```bash
npx web-ext sign --source-dir extension --channel unlisted --api-key "$AMO_JWT_ISSUER" --api-secret "$AMO_JWT_SECRET"
```

Install the signed `.xpi` it produces by opening it in Firefox.
