# Samsung TV Remote Card

Custom Lovelace card for Home Assistant: a Samsung TV remote with a navigation
touchpad and haptic feedback, designed for the
[SamsungTV Smart](https://github.com/ollo69/ha-samsungtv-smart) integration.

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
    - name: Spotify
      icon: mdi:spotify
      app_id: "3201606009684"
    - name: ITPV Smarter Pro
      icon: mdi:television-play
      source: ITPV Smarter Pro
    - name: Twitch
      icon: mdi:twitch
      source: Twitch
```

## Options

| Option                | Type   | Description                                                                                                                     |
| --------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------- |
| `entity`              | string | **Required.** The TV's `remote.*` entity                                                                                        |
| `title`               | string | Title displayed at the top of the card                                                                                          |
| `apps`                | list   | Up to 4 apps (MDI icon + `app_id`, `source`, `command` or `service`)                                                             |
| `double_tap_keycode`  | string | Key sent on a touchpad double-tap (default `KEY_RETURN`)                                                                        |
| `swipe_threshold`     | number | Swipe sensitivity in pixels (default `30`)                                                                                      |
| `media_player_entity` | string | Companion `media_player.*` entity (default: `entity` with the `media_player` domain) — used for the mute icon and app launching |

## Apps

**There is no `KEY_YOUTUBE` or `KEY_SPOTIFY` keycode.** Samsung TVs have no
remote key per app, so `remote.send_command` cannot start one — on this
integration `remote.send_command` only forwards key codes to `play_media` with
`media_content_type: send_key`. Apps are launched through the `media_player.*`
entity instead, with either of the two options below.

### `app_id` — launch by Tizen app id (recommended)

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

For any other app, read the ids from the Home Assistant log: at startup the
integration generates the list of installed applications and logs it. That log
line is also what you copy into the integration's `Application list` option.

If an app refuses to start, force a launch method with `launch_method`
(`run_app`, `run_app_remote` or `run_app_rest`) — the card appends it as
`<app_id>@<launch_method>`:

```yaml
- name: YouTube
  icon: mdi:youtube
  app_id: "111299001912"
  launch_method: run_app_rest
```

### `source` — launch by name

Calls `media_player.select_source`. The integration puts the configured
applications in `source_list` next to the inputs, so the same option also
selects `TV`, `HDMI1`, … The name must match `source_list` **exactly**.

```yaml
- name: Twitch
  icon: mdi:twitch
  source: Twitch
```

Two advantages over `app_id`: if the TV is off it is turned on first and the
source is applied once it is up, and the running app is reported back so the
card highlights the matching button. Its requirement is that the app is present
in the integration's application list — if it isn't, the card dims the button
and logs the available `source_list` to the browser console.

### `command` — plain remote key

For real key codes only, e.g. `KEY_APP_LIST` (opens the TV's app list),
`KEY_HDMI1`, `KEY_TV`.

```yaml
- name: Apps
  icon: mdi:apps
  command: KEY_APP_LIST
```

### `service` — anything else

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

## Touchpad gestures

| Gesture                        | Action                                                                             |
| ------------------------------ | ---------------------------------------------------------------------------------- |
| Swipe up/down/left/right       | `KEY_UP` / `KEY_DOWN` / `KEY_LEFT` / `KEY_RIGHT` — repeats while you keep dragging  |
| Single tap                     | `KEY_ENTER`                                                                        |
| Double tap                     | `double_tap_keycode` (default `KEY_RETURN`)                                        |
| Arrow keys / Enter / Backspace | Same keys, when the touchpad has focus                                             |

Every action triggers haptic feedback (Home Assistant companion app haptics,
plus `navigator.vibrate` where supported).

The bottom bar sends `KEY_RETURN` (back), `KEY_HOME` (home) and `KEY_SOURCE`
(source). Holding volume + / − repeats the command.
