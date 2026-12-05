/**
 * App shell: owns the render loop, input, and the hidden UI.
 *
 * Loop rules (spec §11):
 *  - requestAnimationFrame with deltaTime clamped to MAX_DELTA_SECONDS so a
 *    background tab never teleports the road on resume.
 *  - travelDistance increases monotonically; the renderer takes it modulo
 *    the route length.
 */

import { DEFAULTS, MAX_DELTA_SECONDS, ROAD, SPEED } from './config';
import { createSettingsPanel, type SettingsPanel } from './controls/settings';
import { createDebugOverlay, type DebugOverlay } from './debug/overlay';
import { Renderer } from './render/renderer';
import { SimClock, formatClock, type ClockMode } from './sim/clock';
import { clamp } from './math/interpolation';

export class ChillwaveApp {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly renderer = new Renderer();
  private readonly panel: SettingsPanel;
  private readonly debug: DebugOverlay;
  private readonly debugEnabled: boolean;

  private travelDistance = 0;
  private clock: SimClock;
  private speedMultiplier: number = DEFAULTS.speedMultiplier;
  private paused = false;
  private lastTime = 0;
  private fpsEma = 60;
  private hideUiTimer: number | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    this.ctx = ctx;
    this.ctx.imageSmoothingEnabled = false;

    canvas.width = DEFAULTS.logicalWidth;
    canvas.height = DEFAULTS.logicalHeight;

    this.panel = createSettingsPanel({
      onSpeedMultiplier: (m) => {
        this.speedMultiplier = clamp(m, SPEED.minMultiplier, SPEED.maxMultiplier);
      },
      onPauseChange: (paused) => this.setPaused(paused),
    });
    this.debug = createDebugOverlay();
    const query = new URLSearchParams(location.search);
    this.debugEnabled = query.has('debug');
    if (this.debugEnabled) this.debug.el.hidden = false;
    // QA hooks: start at a specific travel distance (e.g. ?dist=153000).
    const dist = Number(query.get('dist'));
    if (Number.isFinite(dist) && dist >= 0) this.travelDistance = dist;
    // Clock QA hooks: ?time=HH:MM, ?clock=simulated|fixed|system, ?daylen=minutes.
    const time = query.get('time');
    let initialMinutes = 8 * 60;
    if (time) {
      const [h, m] = time.split(':').map(Number);
      if (Number.isFinite(h) && Number.isFinite(m)) initialMinutes = h * 60 + m;
    }
    const daylen = Number(query.get('daylen'));
    const mode = (query.get('clock') as ClockMode | null) ?? 'simulated';
    this.clock = new SimClock(
      initialMinutes,
      Number.isFinite(daylen) && daylen > 0 ? daylen : DEFAULTS.dayLengthMinutes,
      mode === 'fixed' || mode === 'system' || mode === 'simulated' ? mode : 'simulated',
    );
  }

  mount(): void {
    document.body.append(this.panel.el, this.debug.el);
    this.fitCanvas();

    window.addEventListener('resize', this.fitCanvas);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('pointermove', this.onPointerMove);
    document.addEventListener('visibilitychange', this.onVisibilityChange);

    requestAnimationFrame(this.frame);
  }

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

  private onKeyDown = (e: KeyboardEvent): void => {
    if (e.code === 'Space') {
      e.preventDefault();
      this.setPaused(!this.paused);
    } else if (e.key === 'f' || e.key === 'F') {
      void this.toggleFullscreen();
    }
  };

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

  private onPointerMove = (): void => {
    document.body.classList.add('ui-visible');
    if (this.hideUiTimer !== null) window.clearTimeout(this.hideUiTimer);
    this.hideUiTimer = window.setTimeout(() => {
      document.body.classList.remove('ui-visible');
      this.hideUiTimer = null;
    }, 3000);
  };

  private onVisibilityChange = (): void => {
    if (!document.hidden) {
      // Reset the clock so the first frame after resume has a sane dt
      // (the clamp also protects us).
      this.lastTime = 0;
    }
  };

  private setPaused(paused: boolean): void {
    this.paused = paused;
    this.panel.sync(paused, this.speedMultiplier);
  }

  private frame = (time: number): void => {
    requestAnimationFrame(this.frame);

    if (this.lastTime === 0) {
      this.lastTime = time;
      return;
    }
    const dt = Math.min((time - this.lastTime) / 1000, MAX_DELTA_SECONDS);
    this.lastTime = time;

    if (dt > 0) {
      this.fpsEma = this.fpsEma * 0.95 + (1 / dt) * 0.05;
    }

    if (!this.paused) {
      this.travelDistance += SPEED.baseUnitsPerSecond * this.speedMultiplier * dt;
      this.clock.update(dt);
    }

    this.renderer.render(this.ctx, this.travelDistance, this.clock.minutes);

    if (this.debugEnabled) {
      this.debug.update({
        fps: this.fpsEma,
        travelDistance: this.travelDistance,
        speedMultiplier: this.speedMultiplier,
        segmentsDrawn: ROAD.drawDistance,
        cityShiftPx: this.renderer.currentCityShift,
        clock: formatClock(this.clock.minutes),
      });
    }
  };
}