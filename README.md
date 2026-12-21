# Temp Voice Bot

A Discord bot that creates **temporary voice channels** when a user joins a designated "Join to Create" voice channel.

## Features

- **Join-to-create**: joining the configured voice channel creates a personal temp VC and moves the user into it.
- **Role gated (Verified role)**: only members with the required role can create/join temp VCs (defaults to role ID `1533942865577906196`).
- **Emoji + name template**: channel names are generated from a template (default: `🎧 {user}`).
- **Control panel buttons**: when a temp VC is created, the bot posts a control panel in the channel's voice chat with the controls you requested.
- **Auto cleanup**: temp channels are deleted when empty (and stale ones are cleaned on bot startup).

## Setup

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Create your bot in the Discord Developer Portal**
   - Create an application + bot, copy the bot token.
   - Enable the **Server Members Intent** (not required) and make sure the bot can see voice states (the **GuildVoiceStates** intent is enabled in code; no privileged toggle needed).
   - Invite the bot with permissions:
     - View Channels
     - Manage Channels
     - Connect
     - Move Members
     - Send Messages (optional, for DMs/errors in context)
   - Recommended invite scopes: `bot applications.commands`.

3. **Configure environment**
   ```bash
   copy .env.example .env
   ```
   Fill in:
   - `DISCORD_TOKEN` – bot token
   - `CLIENT_ID` – application/client ID
   - `GUILD_ID` – server ID (commands are registered as guild commands)
   - `REQUIRED_ROLE_ID` – role ID required to use temp VCs (pre-set to `1533942865577906196`, the Verified role)
   - `JOIN_TO_CREATE_CHANNEL_ID` – (optional default) the join-to-create voice channel ID
   - `TEMP_CHANNEL_CATEGORY_ID` – (optional) category for created channels
   - `DEFAULT_TEMPLATE` – default name template (default: `🎧 {user}`)
   - `DEFAULT_USER_LIMIT` – default user limit (`0` = unlimited)
   - `DEFAULT_BITRATE_KBPS` – optional bitrate in kbps

   > You can also configure everything in Discord with `/tempvoice setup` (recommended). Values set via commands are saved to `data/tempvoice.json`.

4. **Register slash commands**
   ```bash
   npm run deploy
   ```

5. **Start the bot**
   ```bash
   npm start
   ```

## Commands

### Admin configuration (`/tempvoice`)
Requires **Manage Server** permission.

- `/tempvoice setup join_channel:<voice> role:<role> [category:<category>]`  
  Set the join-to-create channel and the required role (use your Verified role: `1533942865577906196`).
- `/tempvoice template template:<text>`  
  Set the channel name template. Placeholders: `{user}`, `{username}`, `{tag}`, `{count}`.  
  Default: `🎧 {user}` (so the channel shows an emoji + the user's name).
- `/tempvoice limit users:<0-99>`  
  Set the default user limit (`0` = unlimited).
- `/tempvoice bitrate kbps:<number>`  
  Set the default bitrate in kbps (omit to reset to Discord default).
- `/tempvoice config`  
  Show the current configuration.
- `/tempvoice list`  
  List tracked active temp channels.
- `/tempvoice disable`  
  Disable creation (clears the join-to-create channel).

### Channel owner controls (`/vc`)
Use these while inside your temp voice channel.

- `/vc rename name:<name>` – rename your channel
- `/vc limit users:<0-99>` – set user limit
- `/vc lock` / `/vc unlock` – lock or unlock the channel
- `/vc permit user:<user>` – allow a user to join when locked
- `/vc reject user:<user>` – kick/block a user from the channel
- `/vc claim` – claim ownership if the original owner left

### Control panel (buttons posted in the temp VC chat)
When a temp channel is created, the bot posts a button panel with these controls:

- **unlock / lock**
- **name**
- **reveal / hide**
- **unblock / block**
- **kick**
- **limit**
- **region**
- **trust / untrust**
- **claim**
- **transfer**
- **delete**

> Most controls require you to be the channel owner and currently inside the channel. `claim` can be used by someone in the channel if the original owner has left.

## How it works

1. An admin runs `/tempvoice setup` to pick the join-to-create channel and the required role (Verified role).
2. When a member with that role joins the join-to-create channel, the bot creates a new voice channel named from the template (e.g. `🎧 Alice`) and moves them into it.
3. The bot posts the control panel in the temp channel's text chat.
4. When the channel becomes empty, the bot deletes it automatically.

## Notes / Permissions

- The bot needs **Manage Channels** and **Move Members** to function.
- If a user without the required role tries to join the join-to-create or a tracked temp channel, the bot disconnects them and attempts to DM them.
- Config/state is stored locally in `data/tempvoice.json` (gitignored).
- This bot registers guild commands (fast to update, per-server). Run `npm run deploy` after pulling updates that change commands.
