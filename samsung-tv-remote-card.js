/*!
 * Samsung TV Remote Card
 * Custom Lovelace card: Samsung TV remote with navigation touchpad + haptic feedback.
 * Designed for the SamsungTV Smart integration (ollo69/ha-samsungtv-smart).
 */

const CARD_VERSION = "1.0.0";

const DEFAULTS = {
  double_tap_keycode: "KEY_RETURN",
  swipe_threshold: 30,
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
  }

  static getStubConfig() {
    return {
      entity: "",
      title: "Samsung TV",
      apps: [
        { name: "YouTube", icon: "mdi:youtube", app_id: "111299001912" },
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
    this._apps = (config.apps || []).slice(0, 4);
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
      const id = app.launch_method
        ? `${app.app_id}@${app.launch_method}`
        : String(app.app_id);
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
        --stvr-panel: var(--ha-card-background, var(--card-background-color));
        --stvr-btn: var(--secondary-background-color);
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
        border: 1px solid var(--divider-color);
        border-radius: 16px;
        padding: 8px;
        background: var(--stvr-panel);
      }
      .grid2 {
        display: grid;
        grid-template-columns: 1fr 1fr;
        grid-template-rows: 1fr 1fr;
        gap: 8px;
      }
      button {
        -webkit-tap-highlight-color: transparent;
        touch-action: manipulation;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 2px;
        border: 1px solid var(--divider-color);
        border-radius: 12px;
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
      button.active {
        border-color: var(--primary-color);
        color: var(--primary-color);
        box-shadow: inset 0 0 0 1px var(--primary-color);
      }
      button.missing {
        opacity: 0.45;
      }
      .app-slot.empty {
        border: 1px dashed var(--divider-color);
        border-radius: 12px;
        background: transparent;
        min-height: 46px;
      }
      .pad-panel { padding: 10px; }
      .touchpad {
        position: relative;
        border: 1px solid var(--divider-color);
        border-radius: 12px;
        background: var(--stvr-btn);
        aspect-ratio: 1 / 1;
        min-height: 180px;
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
      .touchpad .hint.up { top: 6px; left: 50%; transform: translateX(-50%); }
      .touchpad .hint.down { bottom: 6px; left: 50%; transform: translateX(-50%); }
      .touchpad .hint.left { left: 6px; top: 50%; transform: translateY(-50%); }
      .touchpad .hint.right { right: 6px; top: 50%; transform: translateY(-50%); }
      .touchpad .hint.center {
        top: 50%; left: 50%; transform: translate(-50%, -50%);
        --mdc-icon-size: 18px;
      }
      .touchpad .hint.flash { opacity: 0.85; color: var(--primary-color); }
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
    vol.className = "panel grid2";
    const volLabel = document.createElement("div");
    volLabel.className = "vol-label";
    volLabel.textContent = "Vol";
    vol.appendChild(volLabel);
    vol.appendChild(this._iconButton("mdi:plus", "Volume up", "KEY_VOLUP", true));
    this._muteBtn = this._iconButton("mdi:volume-off", "Mute", "KEY_MUTE");
    vol.appendChild(this._muteBtn);
    vol.appendChild(this._iconButton("mdi:minus", "Volume down", "KEY_VOLDOWN", true));
    top.appendChild(vol);

    const apps = document.createElement("div");
    apps.className = "panel grid2";
    this._appButtons = [];
    for (let i = 0; i < 4; i++) {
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
      icon.setAttribute("icon", app.icon || "mdi:apps");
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
    pad.setAttribute("role", "application");
    pad.setAttribute("aria-label", "Navigation touchpad");
    pad.tabIndex = 0;
    this._hints = {};
    [
      ["up", "mdi:chevron-up"],
      ["down", "mdi:chevron-down"],
      ["left", "mdi:chevron-left"],
      ["right", "mdi:chevron-right"],
      ["center", "mdi:circle-outline"],
    ].forEach(([pos, icon]) => {
      const el = document.createElement("ha-icon");
      el.className = `hint ${pos}`;
      el.setAttribute("icon", icon);
      pad.appendChild(el);
      this._hints[pos] = el;
    });
    this._attachTouchpad(pad);
    padPanel.appendChild(pad);
    card.appendChild(padPanel);

    /* --- bottom bar --- */
    const bottom = document.createElement("div");
    bottom.className = "panel bottom";
    bottom.appendChild(this._iconButton("mdi:keyboard-return", "Back", "KEY_RETURN"));
    bottom.appendChild(this._iconButton("mdi:home-outline", "Home", "KEY_HOME"));
    bottom.appendChild(this._iconButton("mdi:menu", "Source", "KEY_SOURCE"));
    card.appendChild(bottom);

    this.shadowRoot.appendChild(style);
    this.shadowRoot.appendChild(card);
    this._built = true;
  }

  _iconButton(icon, label, command, repeat = false) {
    const btn = document.createElement("button");
    btn.setAttribute("aria-label", label);
    btn.title = label;
    const el = document.createElement("ha-icon");
    el.setAttribute("icon", icon);
    btn.appendChild(el);
    btn.addEventListener("click", () => this._key(command));
    if (repeat) {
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

  /* ---------- touchpad gestures ---------- */

  _attachTouchpad(pad) {
    const threshold = Number(this._config.swipe_threshold) || DEFAULTS.swipe_threshold;
    let startX = 0,
      startY = 0,
      lastX = 0,
      lastY = 0,
      startTime = 0,
      navFired = false;

    const flash = (pos) => {
      const el = this._hints[pos];
      if (!el) return;
      el.classList.add("flash");
      setTimeout(() => el.classList.remove("flash"), 150);
    };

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
      const keys = { up: "KEY_UP", down: "KEY_DOWN", left: "KEY_LEFT", right: "KEY_RIGHT" };
      this._key(keys[dir]);
      flash(dir);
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
          flash("center");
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
    if (mp && this._muteBtn) {
      const muted = mp.attributes.is_volume_muted === true;
      this._muteBtn.querySelector("ha-icon").setAttribute("icon", muted ? "mdi:volume-off" : "mdi:volume-high");
    }

    const needsMediaPlayer = (this._appButtons || []).some(
      ({ app }) => app.source || app.app_id
    );
    if (!mp && needsMediaPlayer && this._warningEl.hidden) {
      this._warningEl.hidden = false;
      this._warningEl.textContent = `media_player entity not found: ${this._mediaPlayer}`;
    }

    const sourceList = mp && mp.attributes.source_list;
    const current = mp && mp.attributes.source;
    (this._appButtons || []).forEach(({ btn, app }) => {
      // The integration reports the running app under its app_list name.
      const label = app.source || app.name;
      btn.classList.toggle("active", Boolean(label && current && current === label));

      // A `source` missing from source_list means the app list is not
      // configured, or the name does not match exactly — dim it and say why.
      const unknown =
        Boolean(app.source) &&
        Array.isArray(sourceList) &&
        sourceList.length > 0 &&
        !sourceList.includes(app.source);
      if (unknown && !btn.classList.contains("missing")) {
        console.warn(
          `[samsung-tv-remote-card] source "${app.source}" is not in ` +
            `${this._mediaPlayer} source_list — available:`,
          sourceList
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

if (!customElements.get("samsung-tv-remote-card")) {
  customElements.define("samsung-tv-remote-card", SamsungTvRemoteCard);
}

window.customCards = window.customCards || [];
window.customCards.push({
  type: "samsung-tv-remote-card",
  name: "Samsung TV Remote Card",
  description: "Samsung TV remote with navigation touchpad and haptic feedback",
  preview: false,
  documentationURL: "https://github.com/Jejesar/samsung-tv-remote-card",
});

console.info(
  `%c SAMSUNG-TV-REMOTE-CARD %c v${CARD_VERSION} `,
  "color: white; background: #1428a0; font-weight: 700;",
  "color: #1428a0; background: white; font-weight: 700;",
);
