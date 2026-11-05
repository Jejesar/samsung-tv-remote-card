# Samsung TV Remote Card

Custom Lovelace card for Home Assistant: a Samsung TV remote with a navigation
touchpad and haptic feedback, designed for the
[SamsungTV Smart](https://github.com/ollo69/ha-samsungtv-smart) integration.

<p align="center">
  <img src="docs/images/remote.png" alt="Samsung TV Remote Card: volume, app shortcuts, touchpad and bottom bar" width="420">
</p>

## Installation via HACS (custom repository)

1. HACS → ⋮ menu (top right) → **Custom repositories**
2. URL: `https://github.com/Jejesar/samsung-tv-remote-card`
   Category: **Dashboard**
3. Search for "Samsung TV Remote Card" in HACS → Download
4. HACS automatically adds the resource to the dashboard
5. Add the card to a dashboard:

```yaml
type: custom:samsung-tv-remote-card
entity: remote.samsung_65_qled
title: Samsung 65" QLED
apps:
  - name: YouTube
    icon: mdi:youtube
    app_id: "111299001912"
  - name: Netflix
    icon: mdi:netflix
    app_id: "11101200001"
  - name: Spotify
    icon: mdi:spotify
    app_id: "3201606009684"
  - name: Twitch
    icon: mdi:twitch
    app_id: Jz7aUrV2Q4.Twitch
```

## Options

| Option                | Type   | Description                                                                                                                                                        |
| --------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `entity`              | string | **Required.** The TV's `remote.*` entity                                                                                                                           |
| `title`               | string | Title displayed at the top of the card                                                                                                                             |
| `apps`                | list   | Up to 6 apps (icon + `app_id`, `source`, `command` or `service`) - 2 columns up to 4 apps, 3 columns for 5-6                                                       |
| `double_tap_keycode`  | string | Key sent on a touchpad double-tap (default `KEY_RETURN`)                                                                                                           |
| `swipe_threshold`     | number | Swipe sensitivity in pixels (default `30`)                                                                                                                         |
| `touchpad_height`     | number | Touchpad height in pixels (default `170`); a string with an explicit unit also works. A height-constrained layout, such as a sections view, can squeeze it smaller |
| `icons`               | map    | Overrides for any of the card's icons - see [Icons](#icons)                                                                                                        |
| `media_player_entity` | string | Companion `media_player.*` entity (default: `entity` with the `media_player` domain) - used for the mute icon and app launching                                    |

## Apps

**There is no `KEY_YOUTUBE` or `KEY_SPOTIFY` keycode.** Samsung TVs have no
remote key per app, so `remote.send_command` cannot start one - on this
integration `remote.send_command` only forwards key codes to `play_media` with
`media_content_type: send_key`. Apps are launched through the `media_player.*`
entity instead - `app_id` or `source` below - and `command` and `service` cover
what is left.

### `app_id` - launch by Tizen app id (recommended)

Calls `media_player.play_media` with `media_content_type: app`. Works whether or
not the integration's application list is configured. Quote the id so YAML keeps
it a string.

```yaml
- name: YouTube
  icon: mdi:youtube
  app_id: "111299001912"
```

Ids documented by the integration:

| App     | App id          |
| ------- | --------------- |
| YouTube | `111299001912`  |
| Spotify | `3201606009684` |
| Netflix | `11101200001`   |

Ids come in two shapes and both are accepted: numeric (`111299001912`) and Tizen
package names (`Jz7aUrV2Q4.Twitch`).

Two ways to find the id of any other app:

- **Start the app on the TV**, then look at the `media_player` entity. When the
  app is not in the integration's application list, the integration puts the raw
  running app id in `media_title` - that string is the id. This is also what the
  card matches to highlight the running app.
- **Read the Home Assistant log at startup**: the integration generates the list
  of installed applications and logs it, in the `Name: id/smartthings_id` form
  used by its `Application list` option.

If an app refuses to start, force a launch method with `launch_method` - the
card appends it as `<app_id>@<launch_method>`:

| `launch_method`  | What the integration does                            |
| ---------------- | ---------------------------------------------------- |
| `run_app`        | WebSocket, the default                               |
| `run_app_remote` | WebSocket through the remote-control channel         |
| `run_app_rest`   | `POST http://<tv>:8001/api/v2/applications/<app_id>` |

`run_app_rest` is the one to try first for a package-name id, since that REST
endpoint takes exactly that form.

```yaml
- name: YouTube
  icon: mdi:youtube
  app_id: "111299001912"
  launch_method: run_app_rest
```

### `source` - launch by name

Calls `media_player.select_source`. The integration puts the configured
applications in `source_list` next to the inputs, so the same option also
selects `TV`, `HDMI1`, … The name must match `source_list` **exactly**.

```yaml
- name: Twitch
  icon: mdi:twitch
  source: Twitch
```

One advantage over `app_id`: if the TV is off it is turned on first and the
source is applied once it is up. Its requirement is that the app is present in
the integration's application list - if it isn't, the card dims the button and
logs the available `source_list` to the browser console.

Adding an app to that list is worth it beyond this option: it makes the TV report
the running app under its real name instead of a raw id. The list entry takes the
`id/smartthings_id` form, where the SmartThings id is the string you read in
`media_title`:

```
Twitch: <id from the startup log>/Jz7aUrV2Q4.Twitch
```

### `command` - plain remote key

For real key codes only, e.g. `KEY_APP_LIST` (opens the TV's app list),
`KEY_HDMI1`, `KEY_TV`.

```yaml
- name: Apps
  icon: mdi:apps
  command: KEY_APP_LIST
```

### `service` - anything else

```yaml
- name: Browser
  icon: mdi:web
  service: media_player.play_media
  service_data:
    entity_id: media_player.samsung_65_qled
    media_content_type: browser
    media_content_id: https://www.home-assistant.io
```

Resolution order when several are set: `service` → `app_id` → `source` →
`command`.

## Visual editor

The card ships a visual editor, so adding it from **Add card → Samsung TV Remote
Card** gives a form rather than raw YAML: entity pickers, sliders for the
touchpad height and swipe sensitivity, a collapsible **Icons** group with one
picker per icon, and one collapsible block per app with an _Add an app_ button
(up to 6).

<p align="center">
  <img src="docs/images/visual-editor.png" alt="The card's visual editor" width="420">
</p>

Every icon field is a standard Home Assistant icon picker, which lists **all
registered icon sets**, not just MDI - so any icon pack you have installed shows
up in the same dropdown.

## Icons

All icons can be replaced through the `icons` key. Only the ones you override
need to be listed; anything absent keeps its default.

| Key              | Default               | Used for                    |
| ---------------- | --------------------- | --------------------------- |
| `volume_up`      | `mdi:plus`            | Volume up                   |
| `volume_down`    | `mdi:minus`           | Volume down                 |
| `volume_muted`   | `mdi:volume-off`      | Mute button while muted     |
| `volume_unmuted` | `mdi:volume-high`     | Mute button while not muted |
| `back`           | `mdi:keyboard-return` | Bottom bar, back            |
| `home`           | `mdi:home-outline`    | Bottom bar, home            |
| `source`         | `mdi:menu`            | Bottom bar, source          |
| `up`             | `mdi:chevron-up`      | Touchpad arrow              |
| `down`           | `mdi:chevron-down`    | Touchpad arrow              |
| `left`           | `mdi:chevron-left`    | Touchpad arrow              |
| `right`          | `mdi:chevron-right`   | Touchpad arrow              |
| `center`         | `mdi:circle-outline`  | Touchpad centre marker      |
| `app_fallback`   | `mdi:apps`            | An app entry with no `icon` |

Any icon set registered in your Home Assistant works - Font Awesome, Material
Symbols, your own custom set. Example with the Font Awesome integration:

```yaml
type: custom:samsung-tv-remote-card
entity: remote.samsung_65_qled
icons:
  volume_up: fa7-solid:plus
  volume_down: fa7-solid:minus
  volume_muted: fa7-solid:volume-xmark
  volume_unmuted: fa7-solid:volume-high
  back: fa7-solid:arrow-left
  home: fa7-solid:house
  source: fa7-solid:bars
apps:
  - name: YouTube
    icon: fa7-brands:youtube
    app_id: "111299001912"
```

Per-app icons stay in each app's own `icon` key; `app_fallback` only applies to
an app that has none.

## Volume and mute

`+` / `−` send `KEY_VOLUP` / `KEY_VOLDOWN` through the `remote` entity, and
repeat while held.

The mute button switches between `mdi:volume-high` and `mdi:volume-off` and gets
highlighted while muted. It takes one of two paths:

- **`media_player.volume_mute`** when the media player is `on` _and_ reports a
  boolean `is_volume_muted`. The integration sends `KEY_MUTE` and updates the
  Home Assistant state in the same call, so the icon flips immediately instead of
  waiting for the next UPnP poll.
- **`KEY_MUTE` through the remote entity** in every other case.

The fallback matters: `async_mute_volume` in the integration returns without
doing anything unless the player is `ON`, so a card that only ever called
`volume_mute` had a dead mute button whenever Home Assistant believed the TV was
off - including when it was wrong about that. The key path has no such guard.

The icon can only follow the real state when something reports it. The
integration reads mute over **UPnP**; if UPnP is unreachable,
`is_volume_muted` never becomes a boolean, the card stays on the key path, and
the icon stays on the unmuted glyph.

## Bubble Card

The card does not depend on [Bubble Card](https://github.com/Clooos/Bubble-Card)

- it exposes no public API for third-party cards - but it reads Bubble Card's
  global CSS variables when they are defined, with stock Home Assistant values as
  fallbacks:

`--bubble-border-radius`, `--bubble-main-background-color`,
`--bubble-secondary-background-color`, `--bubble-button-background-color`,
`--bubble-border`.

So if Bubble Card is installed and its variables are set in your theme, the
remote picks up the same radius and surfaces automatically, with no option to
set. You can also drop the card inside a Bubble Card pop-up, which accepts any
custom card:

```yaml
type: custom:bubble-card
card_type: pop-up
hash: "#tv"
cards:
  - type: custom:samsung-tv-remote-card
    entity: remote.samsung_65_qled
```

<p align="center">
  <img src="docs/images/bubble-popup.png" alt="The card inside a Bubble Card pop-up, with Font Awesome icons" width="420">
</p>

## Touchpad gestures

| Gesture                        | Action                                                                             |
| ------------------------------ | ---------------------------------------------------------------------------------- |
| Swipe up/down/left/right       | `KEY_UP` / `KEY_DOWN` / `KEY_LEFT` / `KEY_RIGHT` - repeats while you keep dragging |
| Tap on an edge arrow           | That direction key - no haptic pulse, only a visual flash                          |
| Single tap (anywhere else)     | `KEY_ENTER`                                                                        |
| Double tap                     | `double_tap_keycode` (default `KEY_RETURN`)                                        |
| Arrow keys / Enter / Backspace | Same keys, when the touchpad has focus                                             |

Every action triggers haptic feedback (Home Assistant companion app haptics,
plus `navigator.vibrate` where supported).

The bottom bar sends `KEY_RETURN` (back), `KEY_HOME` (home) and `KEY_SOURCE`
(source). Holding volume + / − repeats the command.
