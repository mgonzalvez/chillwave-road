/**
 * App shell: owns the render loop, input, settings wiring, and the hidden
 * UI (spec §10-§11).
 *
 * Loop rules:
 *  - requestAnimationFrame with deltaTime clamped to MAX_DELTA_SECONDS so a
 *    background tab never teleports the road on resume.
 *  - travelDistance increases monotonically; the renderer takes it modulo
 *    the route length.
 *  - The simulated clock advances independently of road speed.
 *  - Target frame rate caps rendering (30 fps preset) without throttling
 *    the simulation.
 */

import { DEFAULTS, MAX_DELTA_SECONDS, SPEED } from './config';
import { EngineAudio } from './audio/engine';
import { createSettingsPanel, type SettingsPanel } from './controls/settings';
import { loadSettings, saveSettings } from './controls/storage';
import { createDebugOverlay, type DebugOverlay } from './debug/overlay';
import { Renderer } from './render/renderer';
import { SimClock, formatClock } from './sim/clock';
import { DEFAULT_SETTINGS, type Settings } from './settings';
import { COURSE_IDS, type CourseId } from './world/courses';
import { THEME_IDS } from './render/themes';

const UI_HIDE_MS = 3000;

export class ChillwaveApp {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private settings: Settings;
  private readonly renderer: Renderer;
  private readonly panel: SettingsPanel;
  private readonly debug: DebugOverlay;
  private readonly debugEnabled: boolean;
  private readonly clock: SimClock;
  private readonly reducedMotion: boolean;

  private travelDistance = 0;
  private paused = false;
  private photoMode = false;
  private readonly engine = new EngineAudio();
  private panelPinned = false;
  private hideUiTimer: number | null = null;
  private lastRenderTime = 0;
  private fpsEma = 60;
  private readonly keysDown = new Set<string>();
  // Nitro bottle button (arcade only): hold to boost.
  private nitroBtn: HTMLButtonElement | null = null;
  private nitroFill: HTMLElement | null = null;
  private lastNitroFill = -1;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    this.ctx = ctx;
    this.ctx.imageSmoothingEnabled = false;

    canvas.width = DEFAULTS.logicalWidth;
    canvas.height = DEFAULTS.logicalHeight;

    // Settings: persisted store first, then URL QA overrides.
    this.settings = loadSettings();
    const query = new URLSearchParams(location.search);
    const time = query.get('time');
    if (time) {
      const [h, m] = time.split(':').map(Number);
      if (Number.isFinite(h) && Number.isFinite(m)) this.settings.timeMinutes = h * 60 + m;
    }
    const clockMode = query.get('clock');
    if (clockMode === 'simulated' || clockMode === 'fixed' || clockMode === 'system') {
      this.settings.clockMode = clockMode;
    }
    const daylen = Number(query.get('daylen'));
    if (Number.isFinite(daylen) && daylen > 0) this.settings.dayLengthMinutes = daylen;
    // QA hook: force the drive mode without touching persisted settings.
    const mode = query.get('mode');
    if (mode === 'screensaver' || mode === 'arcade') this.settings.mode = mode;
    // QA hook: force a course for map/road screenshots.
    const course = query.get('course');
    if (course && COURSE_IDS.includes(course as CourseId)) {
      this.settings.course = course as CourseId;
    }
    const weather = query.get('weather');
    if (weather === 'clear' || weather === 'fog' || weather === 'rain') {
      this.settings.weather = weather;
    }
    // QA hook: force track rotation (off for lap-seam/lap-count gates that
    // must not have the track advance under them).
    const rot = query.get('rot');
    if (rot === 'off' || rot === 'auto') this.settings.trackRotation = rot;
    // QA hook: force a color theme (differential smoke + gallery captures).
    const theme = query.get('theme');
    if (theme && THEME_IDS.includes(theme)) {
      this.settings.theme = theme as Settings['theme'];
    }

    this.renderer = new Renderer(this.settings);
    this.clock = new SimClock(
      this.settings.timeMinutes,
      this.settings.dayLengthMinutes,
      this.settings.clockMode,
    );

    this.debug = createDebugOverlay();
    this.debugEnabled = query.has('debug');
    if (this.debugEnabled) this.debug.el.hidden = false;
    const dist = Number(query.get('dist'));
    if (Number.isFinite(dist) && dist >= 0) {
      this.travelDistance = dist;
      // Lap counting anchors to the CURRENT distance so a QA jump can
      // never fire a phantom seam crossing on the first frame.
      this.renderer.reanchorLaps(dist);
    }
    // QA hook: start paused (stash-and-diff captures need deterministic
    // frames; see AGENTS.md invariant 6).
    if (query.has('paused')) this.paused = true;

    this.panel = createSettingsPanel({
      onChange: (patch) => this.applyPatch(patch),
      onInteract: () => this.revealUi(),
      onPauseToggle: () => this.togglePause(),
      onFullscreen: () => void this.toggleFullscreen(),
      onRestoreDefaults: () => this.restoreDefaults(),
    });

    // Reduced motion: still scene on load unless the user opted in (spec §3).
    this.reducedMotion =
      typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (this.reducedMotion && !this.settings.motionAllowed) this.paused = true;

    
    // Persisted engine audio arms on the first user gesture (autoplay
    // policy): the checkbox state stays honest without a silent context.
    if (this.settings.engineAudio) {
      const arm = (): void => {
        this.engine.setEnabled(true);
        window.removeEventListener('pointerdown', arm);
        window.removeEventListener('keydown', arm);
      };
      window.addEventListener('pointerdown', arm);
      window.addEventListener('keydown', arm);
    }
document.body.classList.toggle('crt', this.settings.crt);
    this.panel.sync(this.settings, this.paused);
    this.panel.setReducedMotionNote(this.reducedMotion && !this.settings.motionAllowed);
    document.body.dataset.theme = this.settings.theme;
  }

  mount(): void {
    document.body.append(this.panel.el, this.debug.el);
    // Nitro bottle button: pointer hold mirrors the N/Shift keys. Arcade
    // only — hidden (and cleared) outside it so the screensaver view and
    // its identity gate stay untouched.
    const btn = document.createElement('button');
    btn.id = 'nitro-btn';
    btn.type = 'button';
    btn.hidden = true;
    btn.setAttribute('aria-label', 'Nitro boost — hold to fire');
    btn.title = 'Hold for nitro (or N / Shift)';
    const fill = document.createElement('span');
    fill.className = 'nitro-fill';
    fill.style.height = '100%';
    btn.append(fill);
    const release = (): void => this.renderer.setNitroHeld(false);
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      btn.setPointerCapture(e.pointerId);
      this.renderer.setNitroHeld(true);
    });
    btn.addEventListener('pointerup', release);
    btn.addEventListener('pointercancel', release);
    btn.addEventListener('lostpointercapture', release);
    document.body.append(btn);
    this.nitroBtn = btn;
    this.nitroFill = fill;
    this.syncNitroUi();
    this.fitCanvas();

    window.addEventListener('resize', this.fitCanvas);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('pointermove', this.onPointerMove);
    document.addEventListener('visibilitychange', this.onVisibilityChange);

    // Holding the pointer in the panel suppresses auto-hide.
    this.panel.el.addEventListener('pointerenter', () => this.cancelHide());
    this.panel.el.addEventListener('pointerleave', () => this.scheduleHide());

    requestAnimationFrame(this.frame);
    // Diagnostics hook: per-frame vehicle screen positions.
    (window as unknown as { __cwrVehicles?: unknown }).__cwrVehicles =
      this.renderer.lastVehiclePositions;
    (window as unknown as { __cwrContacts?: unknown }).__cwrContacts =
      this.renderer.lastContact;
    (window as unknown as { __cwrPlayerRect?: unknown }).__cwrPlayerRect =
      this.renderer.playerRect;
    (window as unknown as { __cwrNitro?: unknown }).__cwrNitro =
      this.renderer.nitro;
    (window as unknown as { __cwrLaps?: unknown }).__cwrLaps = this.renderer.lapTracker;
    (window as unknown as { __cwrHud?: unknown }).__cwrHud = this.renderer.hudState;
  }

  // ---------------------------------------------------------------- settings

  private applyPatch(patch: Partial<Settings>): void {
    // Replace (never mutate) the settings object: the renderer compares
    // old vs new references to decide whether to rebuild the world.
    this.settings = { ...this.settings, ...patch };
    saveSettings(this.settings);
    if (patch.dayLengthMinutes !== undefined) this.clock.dayLengthMinutes = patch.dayLengthMinutes;
    if (patch.clockMode !== undefined) this.clock.mode = patch.clockMode;
    if (patch.timeMinutes !== undefined) this.clock.setMinutes(patch.timeMinutes);
    if (patch.engineAudio !== undefined) {
      this.engine.setEnabled(this.settings.engineAudio);
    }
    this.renderer.applySettings(this.settings);
    this.panel.sync(this.settings, this.paused);
    this.syncNitroUi();
    document.body.dataset.theme = this.settings.theme;
    document.body.classList.toggle('crt', this.settings.crt);
  }

  /** Bottle button visibility + held-state hygiene across mode switches. */
  private syncNitroUi(): void {
    if (!this.nitroBtn) return;
    const show = this.settings.mode === 'arcade';
    this.nitroBtn.hidden = !show;
    if (!show) this.renderer.setNitroHeld(false);
  }

  private restoreDefaults(): void {
    this.engine.setEnabled(false);
    this.settings = { ...DEFAULT_SETTINGS };
    saveSettings(this.settings);
    this.clock.setMinutes(DEFAULT_SETTINGS.timeMinutes);
    this.clock.dayLengthMinutes = DEFAULT_SETTINGS.dayLengthMinutes;
    this.clock.mode = DEFAULT_SETTINGS.clockMode;
    this.renderer.applySettings(this.settings);
    this.panel.sync(this.settings, this.paused);
    this.syncNitroUi();
    document.body.dataset.theme = this.settings.theme;
    document.body.classList.toggle('crt', this.settings.crt);
  }

  // ------------------------------------------------------------------- input

  private isInteractiveTarget(e: KeyboardEvent): boolean {
    const tag = (e.target as HTMLElement | null)?.tagName;
    return tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || tag === 'BUTTON';
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    const key = e.key.toLowerCase();
    if (this.settings.mode === 'arcade' && this.settings.manualDrive && this.isDriveKey(key)) {
      e.preventDefault();
      this.keysDown.add(key);
      this.updateDriveInput();
    }
    // Nitro: hold N or Shift (arcade only; the bottle button is the pointer
    // path). Held state lives in the renderer, so a mode switch clears it.
    if (
      this.settings.mode === 'arcade' &&
      (key === 'shift' || key === 'n') &&
      !this.isInteractiveTarget(e)
    ) {
      this.renderer.setNitroHeld(true);
    }
    if (e.code === 'Space') {
      if (this.isInteractiveTarget(e)) return; // let controls keep Space semantics
      e.preventDefault();
      this.togglePause();
    } else if (e.key === 'f' || e.key === 'F') {
      if (this.isInteractiveTarget(e)) return;
      void this.toggleFullscreen();
    } else if (e.key === 'p' || e.key === 'P') {
      this.togglePhotoMode();
    } else if (e.key === 's' || e.key === 'S') {
      if (this.isInteractiveTarget(e)) return;
      this.togglePanel();
    } else if (e.key === 'Escape') {
      this.panelPinned = false;
      this.releaseFocus();
      this.hideUi();
    }
  };

  /** Photo mode: clean frame for screenshots — UI hidden, clock frozen. */
  private togglePhotoMode(): void {
    this.photoMode = !this.photoMode;
    document.body.classList.toggle('photo', this.photoMode);
    this.renderer.photoMode = this.photoMode;
    if (this.photoMode) this.hideUi();
  }

  private togglePanel(): void {
    this.panelPinned = !this.panelPinned;
    if (this.panelPinned) {
      this.revealUi();
      this.cancelHide();
      // Keyboard users land in the panel instead of on a hidden background.
      const first = this.panel.el.querySelector<HTMLElement>('select, input, button');
      first?.focus();
    } else {
      this.releaseFocus();
      this.hideUi();
    }
  }

  private async toggleFullscreen(): Promise<void> {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // Fullscreen requires a user gesture; ignore rejections.
    }
  }

  private onKeyUp = (e: KeyboardEvent): void => {
    const key = e.key.toLowerCase();
    if (key === 'shift' || key === 'n') this.renderer.setNitroHeld(false);
    if (this.keysDown.delete(key)) this.updateDriveInput();
  };

  private isDriveKey(key: string): boolean {
    return (
      key === 'arrowup' || key === 'arrowdown' || key === 'arrowleft' || key === 'arrowright' ||
      key === 'w' || key === 'a' || key === 'd'
    );
  }

  private updateDriveInput(): void {
    const left = this.keysDown.has('arrowleft') || this.keysDown.has('a');
    const right = this.keysDown.has('arrowright') || this.keysDown.has('d');
    this.renderer.playerInput = {
      throttle: this.keysDown.has('arrowup') || this.keysDown.has('w'),
      brake: this.keysDown.has('arrowdown'),
      steer: left && !right ? -1 : right && !left ? 1 : 0,
    };
  }

  private onPointerMove = (): void => {
    this.revealUi();
    this.scheduleHide();
  };

  /** Return focus to the canvas if the keyboard was inside the panel. */
  private releaseFocus(): void {
    if (this.panel.el.contains(document.activeElement)) {
      this.canvas.focus({ preventScroll: true });
    }
  }

  private revealUi(): void {
    document.body.classList.add('ui-visible');
    this.cancelHide();
  }

  private cancelHide(): void {
    if (this.hideUiTimer !== null) {
      window.clearTimeout(this.hideUiTimer);
      this.hideUiTimer = null;
    }
  }

  private scheduleHide(): void {
    this.cancelHide();
    this.hideUiTimer = window.setTimeout(() => this.hideUi(), UI_HIDE_MS);
  }

  private hideUi(): void {
    this.cancelHide();
    document.body.classList.remove('ui-visible');
  }

  private onVisibilityChange = (): void => {
    if (!document.hidden) {
      this.lastRenderTime = 0; // sane dt on the first frame after resume
    }
  };

  private togglePause(): void {
    this.setPaused(!this.paused);
  }

  private setPaused(paused: boolean): void {
    this.paused = paused;
    // Resuming counts as the reduced-motion opt-in (spec §3).
    if (!paused && this.reducedMotion && !this.settings.motionAllowed) {
      this.settings.motionAllowed = true;
      saveSettings(this.settings);
      this.panel.setReducedMotionNote(false);
    }
    this.panel.sync(this.settings, this.paused);
  }

  // -------------------------------------------------------------------- loop

  private fitCanvas = (): void => {
    // Integer-scale nearest-neighbour fit when possible; fractional contain
    // fit on windows smaller than the logical resolution. CSS
    // `image-rendering: pixelated` does the actual upscaling.
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const fit = Math.min(vw / DEFAULTS.logicalWidth, vh / DEFAULTS.logicalHeight);
    const scale = fit >= 1 ? Math.floor(fit) : fit;
    this.canvas.style.width = `${DEFAULTS.logicalWidth * scale}px`;
    this.canvas.style.height = `${DEFAULTS.logicalHeight * scale}px`;
  };

  private frame = (time: number): void => {
    requestAnimationFrame(this.frame);

    if (this.lastRenderTime === 0) {
      this.lastRenderTime = time;
      return;
    }
    const dt = Math.min((time - this.lastRenderTime) / 1000, MAX_DELTA_SECONDS);

    // Target-fps cap: skip rendering, never skip simulation.
    const minInterval = 1000 / this.settings.targetFps;
    if (time - this.lastRenderTime < minInterval - 1) return;
    const renderDt = (time - this.lastRenderTime) / 1000;
    this.lastRenderTime = time;

    if (dt > 0) this.fpsEma = this.fpsEma * 0.95 + (1 / renderDt) * 0.05;

    if (!this.paused) {
      // Arcade mode drives the world with the player car: manual throttle
      // and autopilot both decide how fast the road scrolls.
      const worldSpeed =
        this.settings.mode === 'arcade'
          ? this.renderer.playerSpeed
          : SPEED.baseUnitsPerSecond * this.settings.speedMultiplier;
      this.travelDistance += worldSpeed * dt;
      if (!this.photoMode) this.clock.update(dt);
    }

    // Engine hum tracks the car (arcade only); silent when paused/photo.
    if (this.engine.enabled && this.settings.mode === 'arcade') {
      const top = SPEED.baseUnitsPerSecond * this.settings.speedMultiplier * 1.25;
      const norm = Math.min(1, Math.max(0, this.renderer.playerSpeed / top));
      this.engine.update(norm, norm, !this.paused && !this.photoMode);
    }

    // Bottle button charge readout (DOM, cheap: only on visible change).
    if (this.nitroFill && this.nitroBtn) {
      const charge = this.renderer.nitro.charge;
      if (Math.abs(charge - this.lastNitroFill) > 0.005) {
        this.lastNitroFill = charge;
        this.nitroFill.style.height = `${Math.round(charge * 100)}%`;
      }
      this.nitroBtn.classList.toggle('boosting', this.renderer.nitro.active);
    }

    this.renderer.render(this.ctx, this.travelDistance, this.clock.minutes, this.paused ? 0 : dt);

    if (this.debugEnabled) {
      this.debug.update({
        fps: this.fpsEma,
        travelDistance: this.travelDistance,
        speedMultiplier: this.settings.speedMultiplier,
        segmentsDrawn: this.renderer.currentDrawDistance,
        cityShiftPx: this.renderer.currentCityShift,
        clock: formatClock(this.clock.minutes),
        visibleTraffic: this.renderer.currentVisibleTraffic,
      });
    }
  };
}