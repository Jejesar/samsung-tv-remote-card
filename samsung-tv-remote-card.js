/*!
 * Samsung TV Remote Card
 * Custom Lovelace card: Samsung TV remote with navigation touchpad + haptic feedback.
 * Designed for the SamsungTV Smart integration (ollo69/ha-samsungtv-smart).
 */

const CARD_VERSION = "1.1.0";

const DEFAULTS = {
  double_tap_keycode: "KEY_RETURN",
  swipe_threshold: 30,
};

const MAX_APPS = 6;

// Every icon is overridable through the `icons` config key, so an external
// icon pack (Font Awesome, Material Symbols, ...) can be used instead of MDI.
const DEFAULT_ICONS = {
  volume_up: "mdi:plus",
  volume_down: "mdi:minus",
  volume_muted: "mdi:volume-off",
  volume_unmuted: "mdi:volume-high",
  back: "mdi:keyboard-return",
  home: "mdi:home-outline",
  source: "mdi:menu",
  up: "mdi:chevron-up",
  down: "mdi:chevron-down",
  left: "mdi:chevron-left",
  right: "mdi:chevron-right",
  center: "mdi:circle-outline",
  app_fallback: "mdi:apps",
};

const ICON_KEYS = Object.keys(DEFAULT_ICONS);

const DIRECTIONS = {
  up: "KEY_UP",
  down: "KEY_DOWN",
  left: "KEY_LEFT",
  right: "KEY_RIGHT",
};

const fireEvent = (node, type, detail) => {
  const event = new Event(type, { bubbles: true, cancelable: false, composed: true });
  event.detail = detail;
  node.dispatchEvent(event);
  return event;
};

const haptic = (kind = "light") => {
  fireEvent(window, "haptic", kind);
  if (navigator.vibrate) navigator.vibrate(kind === "medium" ? 20 : 10);
};

class SamsungTvRemoteCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._built = false;
    this._tapTimer = null;
    this._repeatTimer = null;
    this._appButtons = [];
  }

  static getConfigElement() {
    return document.createElement("samsung-tv-remote-card-editor");
  }

  static getStubConfig(hass) {
    const remote = hass ? Object.keys(hass.states).find((e) => e.startsWith("remote.")) : null;
    return {
      entity: remote || "",
      title: "Samsung TV",
      apps: [
        { name: "YouTube", icon: "mdi:youtube", app_id: "111299001912" },
        { name: "Netflix", icon: "mdi:netflix", app_id: "11101200001" },
        { name: "Spotify", icon: "mdi:spotify", app_id: "3201606009684" },
      ],
    };
  }

  setConfig(config) {
    if (!config || !config.entity) {
      throw new Error("You need to define an entity (remote.*)");
    }
    if (!config.entity.startsWith("remote.")) {
      throw new Error("entity must be a remote.* entity");
    }
    this._config = { ...DEFAULTS, ...config };
    this._icons = { ...DEFAULT_ICONS, ...(config.icons || {}) };
    this._apps = (config.apps || []).slice(0, MAX_APPS);
    this._built = false;
    this.shadowRoot.innerHTML = "";
    if (this._hass) this._build();
  }

  set hass(hass) {
    this._hass = hass;
    if (!this._config) return;
    if (!this._built) this._build();
    this._update();
  }

  getCardSize() {
    return 8;
  }

  /* ---------- services ---------- */

  get _mediaPlayer() {
    return this._config.media_player_entity || this._config.entity.replace("remote.", "media_player.");
  }

  _send(command) {
    if (!this._hass || !command) return;
    this._hass.callService("remote", "send_command", {
      entity_id: this._config.entity,
      command,
    });
  }

  _key(command, hapticKind = "light") {
    haptic(hapticKind);
    this._send(command);
  }

  _toggleMute() {
    haptic("light");
    const mp = this._hass.states[this._mediaPlayer];
    const muted = mp && mp.attributes.is_volume_muted;

    // media_player.volume_mute is the nicer path: the integration sends
    // KEY_MUTE and updates the Home Assistant state at once, so the icon flips
    // without waiting for the next UPnP poll. But it drops the call outright
    // unless the player is ON, and it needs a known mute state to toggle
    // against. Whenever either is missing, use the raw key instead — that path
    // has no state guard, so the button always does something.
    if (mp && mp.state === "on" && typeof muted === "boolean") {
      this._hass.callService("media_player", "volume_mute", {
        entity_id: this._mediaPlayer,
        is_volume_muted: !muted,
      });
      return;
    }
    this._send("KEY_MUTE");
  }

  _runApp(app) {
    haptic("medium");
    const mediaPlayer = app.media_player_entity || this._mediaPlayer;

    // Explicit service call — escape hatch for anything else.
    if (app.service) {
      const [domain, service] = app.service.split(".");
      if (!domain || !service) return;
      this._hass.callService(domain, service, app.service_data || app.data || {});
      return;
    }

    // Launch by Tizen app id. samsungtv_smart maps media_content_type "app"
    // to _async_launch_app(); an optional launch method can be appended,
    // e.g. "111299001912@run_app_rest".
    if (app.app_id) {
      const id = app.launch_method ? `${app.app_id}@${app.launch_method}` : String(app.app_id);
      this._hass.callService("media_player", "play_media", {
        entity_id: mediaPlayer,
        media_content_type: "app",
        media_content_id: id,
      });
      return;
    }

    // Launch by name: the integration lists apps in source_list. This path
    // also turns the TV on and replays the source when it was off.
    if (app.source) {
      this._hass.callService("media_player", "select_source", {
        entity_id: mediaPlayer,
        source: app.source,
      });
      return;
    }

    // Plain remote key (KEY_APP_LIST, KEY_HDMI1, ...).
    if (app.command) this._send(app.command);
  }

  /* ---------- rendering ---------- */

  _build() {
    const cfg = this._config;
    const style = document.createElement("style");
    style.textContent = `
      :host { display: block; }
      ha-card {
        display: flex;
        flex-direction: column;
        gap: 10px;
        padding: 12px;
        /* Bubble Card sets these globally when it is installed and themed, so
           the remote blends in; the fallbacks keep stock HA looking right. */
        --stvr-radius: var(--bubble-border-radius, 16px);
        --stvr-panel: var(--bubble-main-background-color,
          var(--ha-card-background, var(--card-background-color)));
        --stvr-btn: var(--bubble-button-background-color,
          var(--bubble-secondary-background-color, var(--secondary-background-color)));
        --stvr-border: var(--bubble-border, 1px solid var(--divider-color));
      }
      .title {
        text-align: center;
        font-size: 1.15rem;
        font-weight: 500;
        color: var(--primary-text-color);
        padding: 2px 0 4px;
      }
      .warning {
        padding: 10px;
        border-radius: 10px;
        background: var(--warning-color, #ffa726);
        color: var(--text-primary-color, #fff);
        font-size: 0.9rem;
      }
      .warning[hidden] { display: none; }
      .top {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 10px;
      }
      .panel {
        border: var(--stvr-border);
        border-radius: var(--stvr-radius);
        padding: 8px;
        background: var(--stvr-panel);
      }
      .grid {
        display: grid;
        gap: 8px;
      }
      .vol {
        grid-template-columns: 1fr 1fr;
        grid-template-rows: 1fr 1fr;
      }
      button {
        -webkit-tap-highlight-color: transparent;
        touch-action: manipulation;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 2px;
        border: var(--stvr-border);
        border-radius: calc(var(--stvr-radius) * 0.7);
        background: var(--stvr-btn);
        color: var(--primary-text-color);
        font: inherit;
        cursor: pointer;
        padding: 0;
        min-height: 46px;
        transition: transform 90ms ease, background 120ms ease;
      }
      button:active {
        transform: scale(0.94);
        background: var(--primary-color);
        color: var(--text-primary-color, #fff);
      }
      button ha-icon { --mdc-icon-size: 22px; }
      button.active {
        border-color: var(--primary-color);
        color: var(--primary-color);
        box-shadow: inset 0 0 0 1px var(--primary-color);
      }
      button.missing { opacity: 0.45; }
      .vol-label {
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 1rem;
        color: var(--secondary-text-color);
        letter-spacing: 0.5px;
      }
      .app-name {
        font-size: 0.6rem;
        line-height: 1;
        max-width: 100%;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        padding: 0 4px;
      }
      .app-slot.empty {
        border: 1px dashed var(--divider-color);
        border-radius: calc(var(--stvr-radius) * 0.7);
        background: transparent;
        min-height: 46px;
      }
      .pad-panel { padding: 10px; }
      .touchpad {
        position: relative;
        border: var(--stvr-border);
        border-radius: calc(var(--stvr-radius) * 0.7);
        background: var(--stvr-btn);
        height: var(--stvr-pad-height, 170px);
        min-height: 100px;
        touch-action: none;
        user-select: none;
        -webkit-user-select: none;
        -webkit-tap-highlight-color: transparent;
        cursor: grab;
        overflow: hidden;
      }
      .touchpad.pressed { cursor: grabbing; }
      .touchpad .hint {
        position: absolute;
        color: var(--secondary-text-color);
        opacity: 0.28;
        --mdc-icon-size: 24px;
        transition: opacity 120ms ease;
      }
      /* Tappable arrows: padding is the touch target, so the icon still sits
         ~10px from the edge while the hit area stays finger-sized. */
      .touchpad .hint.tappable {
        padding: 10px;
        cursor: pointer;
        opacity: 0.4;
      }
      .touchpad .hint.tappable:hover { opacity: 0.75; }
      .touchpad .hint.up { top: 0; left: 50%; transform: translateX(-50%); }
      .touchpad .hint.down { bottom: 0; left: 50%; transform: translateX(-50%); }
      .touchpad .hint.left { left: 0; top: 50%; transform: translateY(-50%); }
      .touchpad .hint.right { right: 0; top: 50%; transform: translateY(-50%); }
      .touchpad .hint.center {
        top: 50%; left: 50%; transform: translate(-50%, -50%);
        --mdc-icon-size: 18px;
        pointer-events: none;
      }
      .touchpad .hint.flash { opacity: 0.95; color: var(--primary-color); }
      .bottom {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        gap: 8px;
      }
    `;

    const card = document.createElement("ha-card");

    const warning = document.createElement("div");
    warning.className = "warning";
    warning.hidden = true;
    this._warningEl = warning;

    if (cfg.title) {
      const title = document.createElement("div");
      title.className = "title";
      title.textContent = cfg.title;
      card.appendChild(title);
    }
    card.appendChild(warning);

    /* --- volume + apps --- */
    const top = document.createElement("div");
    top.className = "top";

    const vol = document.createElement("div");
    vol.className = "panel grid vol";
    const volLabel = document.createElement("div");
    volLabel.className = "vol-label";
    volLabel.textContent = "Vol";
    vol.appendChild(volLabel);
    vol.appendChild(
      this._iconButton(this._icons.volume_up, "Volume up", {
        command: "KEY_VOLUP",
        repeat: true,
      }),
    );
    this._muteBtn = this._iconButton(this._icons.volume_unmuted, "Mute", {
      onClick: () => this._toggleMute(),
    });
    vol.appendChild(this._muteBtn);
    vol.appendChild(
      this._iconButton(this._icons.volume_down, "Volume down", {
        command: "KEY_VOLDOWN",
        repeat: true,
      }),
    );
    top.appendChild(vol);

    // 1-4 apps keep the sketched 2x2 grid; 5-6 switch to 3 columns so the
    // panel still has two rows and stays the same height as the volume block.
    const columns = this._apps.length > 4 ? 3 : 2;
    const slots = Math.max(columns * 2, this._apps.length);
    const apps = document.createElement("div");
    apps.className = "panel grid apps";
    apps.style.gridTemplateColumns = `repeat(${columns}, 1fr)`;
    this._appButtons = [];
    for (let i = 0; i < slots; i++) {
      const app = this._apps[i];
      if (!app) {
        const slot = document.createElement("div");
        slot.className = "app-slot empty";
        apps.appendChild(slot);
        continue;
      }
      const btn = document.createElement("button");
      btn.className = "app-slot";
      btn.title = app.name || "";
      btn.setAttribute("aria-label", app.name || "app");
      const icon = document.createElement("ha-icon");
      icon.setAttribute("icon", app.icon || this._icons.app_fallback);
      btn.appendChild(icon);
      if (app.name && app.show_name !== false) {
        const name = document.createElement("div");
        name.className = "app-name";
        name.textContent = app.name;
        btn.appendChild(name);
      }
      btn.addEventListener("click", () => this._runApp(app));
      this._appButtons.push({ btn, app });
      apps.appendChild(btn);
    }
    top.appendChild(apps);
    card.appendChild(top);

    /* --- touchpad --- */
    const padPanel = document.createElement("div");
    padPanel.className = "panel pad-panel";
    const pad = document.createElement("div");
    pad.className = "touchpad";
    if (cfg.touchpad_height) {
      // A bare number means pixels; a string keeps whatever unit it carries.
      const h = cfg.touchpad_height;
      pad.style.setProperty("--stvr-pad-height", typeof h === "number" ? `${h}px` : h);
    }
    pad.setAttribute("role", "application");
    pad.setAttribute("aria-label", "Navigation touchpad");
    pad.tabIndex = 0;
    this._hints = {};
    ["up", "down", "left", "right", "center"].forEach((pos) => {
      const icon = this._icons[pos];
      const el = document.createElement("ha-icon");
      el.className = `hint ${pos}`;
      el.setAttribute("icon", icon);
      if (DIRECTIONS[pos]) {
        el.classList.add("tappable");
        el.setAttribute("role", "button");
        el.setAttribute("aria-label", pos);
        // Tapping an arrow sends its direction. Deliberately silent: no
        // haptic pulse, only the visual flash, and the touchpad below never
        // sees the event so it cannot be read as a tap (KEY_ENTER).
        el.addEventListener("pointerdown", (ev) => {
          ev.stopPropagation();
          ev.preventDefault();
          this._send(DIRECTIONS[pos]);
          this._flashHint(pos);
        });
      }
      pad.appendChild(el);
      this._hints[pos] = el;
    });
    this._attachTouchpad(pad);
    padPanel.appendChild(pad);
    card.appendChild(padPanel);

    /* --- bottom bar --- */
    const bottom = document.createElement("div");
    bottom.className = "panel bottom";
    bottom.appendChild(this._iconButton(this._icons.back, "Back", { command: "KEY_RETURN" }));
    bottom.appendChild(this._iconButton(this._icons.home, "Home", { command: "KEY_HOME" }));
    bottom.appendChild(this._iconButton(this._icons.source, "Source", { command: "KEY_SOURCE" }));
    card.appendChild(bottom);

    this.shadowRoot.appendChild(style);
    this.shadowRoot.appendChild(card);
    this._built = true;
  }

  _iconButton(icon, label, { command, onClick, repeat = false } = {}) {
    const btn = document.createElement("button");
    btn.setAttribute("aria-label", label);
    btn.title = label;
    const el = document.createElement("ha-icon");
    el.setAttribute("icon", icon);
    btn.appendChild(el);
    btn.addEventListener("click", onClick || (() => this._key(command)));
    if (repeat && command) {
      const start = () => {
        this._stopRepeat();
        this._repeatTimer = setTimeout(() => {
          this._repeatTimer = setInterval(() => this._key(command), 220);
        }, 500);
      };
      btn.addEventListener("pointerdown", start);
      ["pointerup", "pointerleave", "pointercancel"].forEach((e) => btn.addEventListener(e, () => this._stopRepeat()));
    }
    return btn;
  }

  _stopRepeat() {
    if (this._repeatTimer) {
      clearTimeout(this._repeatTimer);
      clearInterval(this._repeatTimer);
      this._repeatTimer = null;
    }
  }

  _flashHint(pos) {
    const el = this._hints && this._hints[pos];
    if (!el) return;
    el.classList.add("flash");
    setTimeout(() => el.classList.remove("flash"), 150);
  }

  /* ---------- touchpad gestures ---------- */

  _attachTouchpad(pad) {
    const threshold = Number(this._config.swipe_threshold) || DEFAULTS.swipe_threshold;
    let startX = 0,
      startY = 0,
      lastX = 0,
      lastY = 0,
      startTime = 0,
      navFired = false;

    pad.addEventListener("pointerdown", (ev) => {
      pad.setPointerCapture(ev.pointerId);
      pad.classList.add("pressed");
      startX = lastX = ev.clientX;
      startY = lastY = ev.clientY;
      startTime = ev.timeStamp;
      navFired = false;
    });

    pad.addEventListener("pointermove", (ev) => {
      if (!pad.hasPointerCapture(ev.pointerId)) return;
      const dx = ev.clientX - lastX;
      const dy = ev.clientY - lastY;
      if (Math.abs(dx) < threshold && Math.abs(dy) < threshold) return;
      let dir;
      if (Math.abs(dx) > Math.abs(dy)) dir = dx > 0 ? "right" : "left";
      else dir = dy > 0 ? "down" : "up";
      this._key(DIRECTIONS[dir]);
      this._flashHint(dir);
      lastX = ev.clientX;
      lastY = ev.clientY;
      navFired = true;
    });

    const end = (ev) => {
      pad.classList.remove("pressed");
      if (pad.hasPointerCapture(ev.pointerId)) pad.releasePointerCapture(ev.pointerId);
      if (navFired) return;
      const moved = Math.hypot(ev.clientX - startX, ev.clientY - startY);
      if (moved > 12 || ev.timeStamp - startTime > 700) return;
      if (this._tapTimer) {
        clearTimeout(this._tapTimer);
        this._tapTimer = null;
        this._key(this._config.double_tap_keycode, "medium");
      } else {
        this._tapTimer = setTimeout(() => {
          this._tapTimer = null;
          this._key("KEY_ENTER", "medium");
          this._flashHint("center");
        }, 260);
      }
    };
    pad.addEventListener("pointerup", end);
    pad.addEventListener("pointercancel", (ev) => {
      pad.classList.remove("pressed");
      if (pad.hasPointerCapture(ev.pointerId)) pad.releasePointerCapture(ev.pointerId);
    });

    pad.addEventListener("keydown", (ev) => {
      const map = {
        ArrowUp: "KEY_UP",
        ArrowDown: "KEY_DOWN",
        ArrowLeft: "KEY_LEFT",
        ArrowRight: "KEY_RIGHT",
        Enter: "KEY_ENTER",
        Backspace: "KEY_RETURN",
      };
      const key = map[ev.key];
      if (!key) return;
      ev.preventDefault();
      this._key(key);
    });
  }

  /* ---------- state ---------- */

  _update() {
    const stateObj = this._hass.states[this._config.entity];
    if (!stateObj) {
      this._warningEl.hidden = false;
      this._warningEl.textContent = `Entity not found: ${this._config.entity}`;
    } else if (stateObj.state === "unavailable") {
      this._warningEl.hidden = false;
      this._warningEl.textContent = `${this._config.entity} is unavailable`;
    } else {
      this._warningEl.hidden = true;
    }

    const mp = this._hass.states[this._mediaPlayer];
    if (this._muteBtn) {
      const muted = mp ? mp.attributes.is_volume_muted === true : false;
      this._muteBtn
        .querySelector("ha-icon")
        .setAttribute("icon", muted ? this._icons.volume_muted : this._icons.volume_unmuted);
      this._muteBtn.classList.toggle("active", muted);
      this._muteBtn.title = muted ? "Unmute" : "Mute";
    }

    if (!mp && this._appButtons.some(({ app }) => app.source || app.app_id)) {
      if (this._warningEl.hidden) {
        this._warningEl.hidden = false;
        this._warningEl.textContent = `media_player entity not found: ${this._mediaPlayer}`;
      }
    }

    const sourceList = mp && mp.attributes.source_list;
    // The running app surfaces in two places: `source` when it is in the
    // integration's app list, `media_title` as the raw app id when it is not
    // (the integration reads that id from the SmartThings channel name).
    const running = [mp && mp.attributes.source, mp && mp.attributes.media_title].filter(Boolean);
    this._appButtons.forEach(({ btn, app }) => {
      const names = [app.source, app.name, app.app_id && String(app.app_id)].filter(Boolean);
      btn.classList.toggle(
        "active",
        running.some((r) => names.includes(r)),
      );

      // A `source` missing from source_list means the app list is not
      // configured, or the name does not match exactly — dim it and say why.
      const unknown =
        Boolean(app.source) && Array.isArray(sourceList) && sourceList.length > 0 && !sourceList.includes(app.source);
      if (unknown && !btn.classList.contains("missing")) {
        console.warn(
          `[samsung-tv-remote-card] source "${app.source}" is not in ` +
            `${this._mediaPlayer} source_list — available:`,
          sourceList,
        );
      }
      btn.classList.toggle("missing", unknown);
    });
  }

  disconnectedCallback() {
    this._stopRepeat();
    if (this._tapTimer) clearTimeout(this._tapTimer);
  }
}

/* ------------------------------------------------------------------ *
 * Visual editor
 * ------------------------------------------------------------------ */

const ICON_LABELS = {
  volume_up: "Volume up",
  volume_down: "Volume down",
  volume_muted: "Mute (muted state)",
  volume_unmuted: "Mute (unmuted state)",
  back: "Back",
  home: "Home",
  source: "Source",
  up: "Touchpad arrow: up",
  down: "Touchpad arrow: down",
  left: "Touchpad arrow: left",
  right: "Touchpad arrow: right",
  center: "Touchpad centre marker",
  app_fallback: "App without an icon",
};

const BASE_LABELS = {
  entity: "Remote entity (required)",
  title: "Title",
  media_player_entity: "Companion media player",
  touchpad_height: "Touchpad height",
  swipe_threshold: "Swipe sensitivity",
  double_tap_keycode: "Double-tap key",
  icons: "Icons",
};

const BASE_HELPERS = {
  media_player_entity: "Defaults to the remote entity in the media_player domain",
  touchpad_height: "Pixels; can be squeezed smaller in a constrained layout",
  swipe_threshold: "Pixels of travel before an arrow is sent; lower is more sensitive",
  double_tap_keycode: "Sent on a double tap in the middle of the touchpad",
  icons: "Any registered icon set works here, not only MDI",
};

const APP_LABELS = {
  name: "Name",
  icon: "Icon",
  app_id: "App id",
  source: "Source name",
  command: "Remote key",
  launch_method: "Launch method",
};

const APP_HELPERS = {
  app_id: "Tizen app id, numeric or package name — the recommended option",
  source: "Must match the media player's source_list exactly",
  command: "A real key code such as KEY_APP_LIST",
  launch_method: "Only needed when an app refuses to start",
};

// Values the card falls back to when the key is absent. The editor shows them
// so the sliders are never parked at their minimum, and prunes them back out on
// save so the YAML only carries real overrides.
const EDITOR_DEFAULTS = {
  touchpad_height: 170,
  swipe_threshold: DEFAULTS.swipe_threshold,
  double_tap_keycode: DEFAULTS.double_tap_keycode,
};

const baseSchema = () => [
  { name: "entity", required: true, selector: { entity: { domain: "remote" } } },
  { name: "title", selector: { text: {} } },
  { name: "media_player_entity", selector: { entity: { domain: "media_player" } } },
  {
    name: "touchpad_height",
    selector: { number: { min: 80, max: 400, step: 10, mode: "slider" } },
  },
  {
    name: "swipe_threshold",
    selector: { number: { min: 5, max: 120, step: 5, mode: "slider" } },
  },
  { name: "double_tap_keycode", selector: { text: {} } },
  {
    name: "icons",
    type: "expandable",
    schema: ICON_KEYS.map((key) => ({ name: key, selector: { icon: {} } })),
  },
];

const APP_SCHEMA = [
  { name: "name", selector: { text: {} } },
  { name: "icon", selector: { icon: {} } },
  { name: "app_id", selector: { text: {} } },
  { name: "source", selector: { text: {} } },
  { name: "command", selector: { text: {} } },
  {
    name: "launch_method",
    selector: {
      select: {
        mode: "dropdown",
        options: [
          { value: "run_app", label: "WebSocket (default)" },
          { value: "run_app_remote", label: "WebSocket remote channel" },
          { value: "run_app_rest", label: "REST" },
        ],
      },
    },
  },
];

/** Drop empty values so the generated YAML stays readable. */
const prune = (obj) => {
  const out = {};
  Object.entries(obj || {}).forEach(([k, v]) => {
    if (v === "" || v === null || v === undefined) return;
    out[k] = v;
  });
  return out;
};

/** Keep only icons that actually differ from the built-in default. */
const pruneIcons = (icons) => {
  const out = {};
  Object.entries(icons || {}).forEach(([k, v]) => {
    if (v && v !== DEFAULT_ICONS[k]) out[k] = v;
  });
  return out;
};

class SamsungTvRemoteCardEditor extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._config = {};
    this._appForms = [];
    this._rendered = false;
  }

  setConfig(config) {
    const prevCount = (this._config.apps || []).length;
    this._config = { ...config };
    if (!this._rendered) {
      this._render();
    } else if ((this._config.apps || []).length !== prevCount) {
      this._render();
    } else {
      this._sync();
    }
  }

  set hass(hass) {
    this._hass = hass;
    if (!this._rendered) {
      this._render();
      return;
    }
    if (this._baseForm) this._baseForm.hass = hass;
    this._appForms.forEach((f) => (f.hass = hass));
  }

  _emit(next) {
    this._config = next;
    this.dispatchEvent(
      new CustomEvent("config-changed", {
        detail: { config: next },
        bubbles: true,
        composed: true,
      }),
    );
  }

  get _baseData() {
    const c = this._config;
    return {
      entity: c.entity || "",
      title: c.title || "",
      media_player_entity: c.media_player_entity || "",
      touchpad_height: c.touchpad_height ?? EDITOR_DEFAULTS.touchpad_height,
      swipe_threshold: c.swipe_threshold ?? EDITOR_DEFAULTS.swipe_threshold,
      double_tap_keycode: c.double_tap_keycode || EDITOR_DEFAULTS.double_tap_keycode,
      // Show the effective icons, so the pickers are never blank.
      icons: { ...DEFAULT_ICONS, ...(this._config.icons || {}) },
    };
  }

  _onBaseChanged(ev) {
    ev.stopPropagation();
    const value = ev.detail.value;
    const next = { ...this._config, ...prune(value) };
    ["title", "media_player_entity", "double_tap_keycode", "touchpad_height", "swipe_threshold"].forEach((k) => {
      const v = value[k];
      if (v === "" || v === undefined || v === null) delete next[k];
      // Keep the YAML free of values that only restate a default.
      else if (EDITOR_DEFAULTS[k] !== undefined && v === EDITOR_DEFAULTS[k]) delete next[k];
    });
    const icons = pruneIcons(value.icons);
    if (Object.keys(icons).length) next.icons = icons;
    else delete next.icons;
    this._emit(next);
  }

  _onAppChanged(index, ev) {
    ev.stopPropagation();
    const apps = [...(this._config.apps || [])];
    apps[index] = prune(ev.detail.value);
    const panel = this._appPanels && this._appPanels[index];
    if (panel) panel.header = apps[index].name || `App ${index + 1}`;
    this._emit({ ...this._config, apps });
  }

  _addApp() {
    const apps = [...(this._config.apps || []), {}];
    this._emit({ ...this._config, apps });
    this._render();
  }

  _removeApp(index) {
    const apps = [...(this._config.apps || [])];
    apps.splice(index, 1);
    const next = { ...this._config, apps };
    if (!apps.length) delete next.apps;
    this._emit(next);
    this._render();
  }

  _sync() {
    if (this._baseForm) this._baseForm.data = this._baseData;
    const apps = this._config.apps || [];
    this._appForms.forEach((f, i) => (f.data = apps[i] || {}));
  }

  _render() {
    if (!this._hass) return;
    this.shadowRoot.innerHTML = "";
    this._appForms = [];
    this._appPanels = [];

    const style = document.createElement("style");
    style.textContent = `
      .section-title {
        font-weight: 500;
        margin: 20px 0 4px;
        color: var(--primary-text-color);
      }
      .hint {
        font-size: 0.85rem;
        color: var(--secondary-text-color);
        margin-bottom: 8px;
      }
      .app {
        border: 1px solid var(--divider-color);
        border-radius: 10px;
        margin-bottom: 8px;
      }
      .app-body { padding: 0 12px 12px; }
      .row {
        display: flex;
        justify-content: flex-end;
        padding-top: 8px;
      }
      button.text {
        background: none;
        border: none;
        color: var(--error-color, #db4437);
        cursor: pointer;
        font: inherit;
        padding: 6px 8px;
      }
      button.add {
        background: var(--primary-color);
        color: var(--text-primary-color, #fff);
        border: none;
        border-radius: 8px;
        padding: 8px 14px;
        font: inherit;
        cursor: pointer;
      }
      button.add[disabled] { opacity: 0.5; cursor: default; }
    `;
    this.shadowRoot.appendChild(style);

    const base = document.createElement("ha-form");
    base.hass = this._hass;
    base.schema = baseSchema();
    base.data = this._baseData;
    base.computeLabel = (schema) => BASE_LABELS[schema.name] || ICON_LABELS[schema.name] || schema.name;
    base.computeHelper = (schema) => BASE_HELPERS[schema.name] || "";
    base.addEventListener("value-changed", (ev) => this._onBaseChanged(ev));
    this._baseForm = base;
    this.shadowRoot.appendChild(base);

    const appsTitle = document.createElement("div");
    appsTitle.className = "section-title";
    appsTitle.textContent = "Apps";
    this.shadowRoot.appendChild(appsTitle);

    const appsHint = document.createElement("div");
    appsHint.className = "hint";
    appsHint.textContent = `Up to ${MAX_APPS}. Fill in one action per app: app id, source name or remote key.`;
    this.shadowRoot.appendChild(appsHint);

    const apps = this._config.apps || [];
    apps.forEach((app, i) => {
      const panel = document.createElement("ha-expansion-panel");
      panel.className = "app";
      panel.outlined = true;
      panel.header = app.name || `App ${i + 1}`;

      const body = document.createElement("div");
      body.className = "app-body";

      const form = document.createElement("ha-form");
      form.hass = this._hass;
      form.schema = APP_SCHEMA;
      form.data = app;
      form.computeLabel = (schema) => APP_LABELS[schema.name] || schema.name;
      form.computeHelper = (schema) => APP_HELPERS[schema.name] || "";
      form.addEventListener("value-changed", (ev) => this._onAppChanged(i, ev));
      this._appForms.push(form);
      body.appendChild(form);

      const row = document.createElement("div");
      row.className = "row";
      const remove = document.createElement("button");
      remove.className = "text";
      remove.textContent = "Remove this app";
      remove.addEventListener("click", () => this._removeApp(i));
      row.appendChild(remove);
      body.appendChild(row);

      panel.appendChild(body);
      this._appPanels.push(panel);
      this.shadowRoot.appendChild(panel);
    });

    const add = document.createElement("button");
    add.className = "add";
    add.textContent = "Add an app";
    add.disabled = apps.length >= MAX_APPS;
    add.addEventListener("click", () => this._addApp());
    this.shadowRoot.appendChild(add);

    this._rendered = true;
  }
}

if (!customElements.get("samsung-tv-remote-card-editor")) {
  customElements.define("samsung-tv-remote-card-editor", SamsungTvRemoteCardEditor);
}

if (!customElements.get("samsung-tv-remote-card")) {
  customElements.define("samsung-tv-remote-card", SamsungTvRemoteCard);
}

window.customCards = window.customCards || [];
window.customCards.push({
  type: "samsung-tv-remote-card",
  name: "Samsung TV Remote Card",
  description: "Samsung TV remote with navigation touchpad and haptic feedback",
  preview: true,
  documentationURL: "https://github.com/Jejesar/samsung-tv-remote-card",
});

console.info(
  `%c SAMSUNG-TV-REMOTE-CARD %c v${CARD_VERSION} `,
  "color: white; background: #1428a0; font-weight: 700;",
  "color: #1428a0; background: white; font-weight: 700;",
);
