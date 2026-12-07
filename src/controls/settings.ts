/**
 * Settings panel (spec §10). Keyboard-operable, labelled controls; the app
 * owns visibility (pointer reveal / S key) and this module owns the DOM.
 * Every control reports through a single onChange(patch) callback so the
 * app can merge, persist and apply changes in one place.
 */

import { DAY_LENGTHS, sanitizePlate, type Settings } from '../settings';
import { COURSES } from '../world/courses';
import { THEMES } from '../render/themes';
import { PLAYER_COLORS, PLATE_MAX } from '../render/vehicles';
import { formatClock } from '../sim/clock';

export interface SettingsCallbacks {
  onChange(patch: Partial<Settings>): void;
  /** Any interaction inside the panel — keeps it from auto-hiding. */
  onInteract(): void;
  onPauseToggle(): void;
  onFullscreen(): void;
  onRestoreDefaults(): void;
}

export interface SettingsPanel {
  el: HTMLElement;
  /** Reflect external state (pause, restore defaults, clock ticks). */
  sync(settings: Settings, paused: boolean): void;
  /** Show/hide the reduced-motion opt-in note. */
  setReducedMotionNote(show: boolean): void;
}

function row(labelText: string, control: HTMLElement): HTMLLabelElement {
  const label = document.createElement('label');
  label.className = 'row';
  const span = document.createElement('span');
  span.textContent = labelText;
  label.append(span, control);
  return label;
}

export function createSettingsPanel(cb: SettingsCallbacks): SettingsPanel {
  const el = document.createElement('div');
  el.id = 'settings-panel';
  el.setAttribute('role', 'group');
  el.setAttribute('aria-label', 'Chillwave Road settings');

  const interact = (): void => cb.onInteract();

  // Speed -------------------------------------------------------------
  const speedSlider = document.createElement('input');
  speedSlider.type = 'range';
  speedSlider.min = '0.25';
  speedSlider.max = '2';
  speedSlider.step = '0.05';
  speedSlider.setAttribute('aria-label', 'Speed multiplier');
  const speedReadout = document.createElement('output');
  speedReadout.className = 'readout';
  speedSlider.addEventListener('input', () => {
    interact();
    cb.onChange({ speedMultiplier: Number(speedSlider.value) });
  });
  const speedRow = row('Speed', speedSlider);
  speedRow.append(speedReadout);

  // Day length --------------------------------------------------------
  const dayLen = document.createElement('select');
  dayLen.setAttribute('aria-label', 'Day length');
  for (const m of DAY_LENGTHS) {
    const opt = document.createElement('option');
    opt.value = String(m);
    opt.textContent = `${m} min`;
    dayLen.append(opt);
  }
  dayLen.addEventListener('change', () => {
    interact();
    cb.onChange({ dayLengthMinutes: Number(dayLen.value) });
  });

  // Time mode ---------------------------------------------------------
  const mode = document.createElement('select');
  mode.setAttribute('aria-label', 'Time mode');
  for (const [v, t] of [
    ['simulated', 'Accelerated cycle'],
    ['fixed', 'Fixed time'],
    ['system', 'System clock'],
  ] as const) {
    const opt = document.createElement('option');
    opt.value = v;
    opt.textContent = t;
    mode.append(opt);
  }
  mode.addEventListener('change', () => {
    interact();
    cb.onChange({ clockMode: mode.value as Settings['clockMode'] });
  });

  // Time-of-day scrubber ---------------------------------------------
  const scrub = document.createElement('input');
  scrub.type = 'range';
  scrub.min = '0';
  scrub.max = '1435';
  scrub.step = '5';
  scrub.setAttribute('aria-label', 'Time of day');
  const scrubReadout = document.createElement('output');
  scrubReadout.className = 'readout';
  scrub.addEventListener('input', () => {
    interact();
    const m = Number(scrub.value);
    scrubReadout.textContent = formatClock(m);
    // Scrubbing previews a phase: hold it fixed until a mode is chosen.
    cb.onChange({ clockMode: 'fixed', timeMinutes: m });
  });
  const scrubRow = row('Time of day', scrub);
  scrubRow.append(scrubReadout);

  // Course -------------------------------------------------------------
  const profile = document.createElement('select');
  profile.setAttribute('aria-label', 'Course');
  for (const c of COURSES) {
    const opt = document.createElement('option');
    opt.value = c.id;
    opt.textContent = c.name;
    opt.title = c.tagline;
    profile.append(opt);
  }
  profile.addEventListener('change', () => {
    interact();
    cb.onChange({ course: profile.value as Settings['course'] });
  });

  // Track rotation -------------------------------------------------------
  const rotation = document.createElement('select');
  rotation.setAttribute('aria-label', 'Track rotation');
  for (const [v, t] of [
    ['auto', 'Auto'],
    ['off', 'Off'],
  ] as const) {
    const opt = document.createElement('option');
    opt.value = v;
    opt.textContent = t;
    rotation.append(opt);
  }
  rotation.title =
    'Auto: arcade changes track each lap, screensaver every 2 simulated days';
  rotation.addEventListener('change', () => {
    interact();
    cb.onChange({ trackRotation: rotation.value as Settings['trackRotation'] });
  });

  // Color theme ---------------------------------------------------------
  const theme = document.createElement('select');
  theme.setAttribute('aria-label', 'Color theme');
  for (const t of THEMES) {
    const opt = document.createElement('option');
    opt.value = t.id;
    opt.textContent = t.name;
    opt.title = t.tagline;
    theme.append(opt);
  }
  theme.addEventListener('change', () => {
    interact();
    cb.onChange({ theme: theme.value as Settings['theme'] });
  });

  // Camera rig -----------------------------------------------------------
  const camera = document.createElement('select');
  camera.setAttribute('aria-label', 'Camera');
  for (const [v, t] of [
    ['chase', 'Chase'],
    ['heli', 'Heli (raised)'],
    ['trackside', 'Trackside (broadcast)'],
    ['drone', 'Drone (overhead)'],
  ] as const) {
    const opt = document.createElement('option');
    opt.value = v;
    opt.textContent = t;
    camera.append(opt);
  }
  camera.addEventListener('change', () => {
    interact();
    cb.onChange({ camera: camera.value as Settings['camera'] });
  });

  // Weather -------------------------------------------------------------
  const weather = document.createElement('select');
  weather.setAttribute('aria-label', 'Weather');
  for (const [v, t] of [
    ['clear', 'Clear'],
    ['fog', 'Fog'],
    ['rain', 'Rain'],
  ] as const) {
    const opt = document.createElement('option');
    opt.value = v;
    opt.textContent = t;
    weather.append(opt);
  }
  weather.addEventListener('change', () => {
    interact();
    cb.onChange({ weather: weather.value as Settings['weather'] });
  });

  // Detail + fps ------------------------------------------------------
  const detail = document.createElement('select');
  detail.setAttribute('aria-label', 'Visual detail');
  for (const v of ['low', 'medium', 'high'] as const) {
    const opt = document.createElement('option');
    opt.value = v;
    opt.textContent = v;
    detail.append(opt);
  }
  detail.addEventListener('change', () => {
    interact();
    cb.onChange({ detail: detail.value as Settings['detail'] });
  });

  const fps = document.createElement('select');
  fps.setAttribute('aria-label', 'Target frame rate');
  for (const v of [30, 60] as const) {
    const opt = document.createElement('option');
    opt.value = String(v);
    opt.textContent = `${v} fps`;
    fps.append(opt);
  }
  fps.addEventListener('change', () => {
    interact();
    cb.onChange({ targetFps: Number(fps.value) as 30 | 60 });
  });

  // Atmosphere toggles --------------------------------------------------
  const toggleKeys = ['stars', 'clouds', 'cityLights', 'crt', 'engineAudio'] as const;
  const toggleLabels: Record<(typeof toggleKeys)[number], string> = {
    stars: 'Stars',
    clouds: 'Clouds',
    cityLights: 'City lights',
    crt: 'CRT overlay',
    engineAudio: 'Engine audio',
  };
  const toggleInputs = {} as Record<(typeof toggleKeys)[number], HTMLInputElement>;
  const checks = document.createElement('div');
  checks.className = 'checks';
  for (const key of toggleKeys) {
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.id = `setting-${key}`;
    input.addEventListener('change', () => {
      interact();
      cb.onChange({ [key]: input.checked } as Partial<Settings>);
    });
    const label = document.createElement('label');
    label.className = 'check';
    label.htmlFor = input.id;
    label.append(input, document.createTextNode(toggleLabels[key]));
    checks.append(label);
    toggleInputs[key] = input;
  }

  // Traffic density ---------------------------------------------------
  const density = document.createElement('select');
  density.setAttribute('aria-label', 'Traffic density');
  for (let i = 0; i <= 12; i++) {
    const opt = document.createElement('option');
    opt.value = String(i);
    opt.textContent = i === 0 ? 'off' : String(i);
    density.append(opt);
  }
  density.addEventListener('change', () => {
    interact();
    cb.onChange({ trafficDensity: Number(density.value) });
  });

  // Drive mode ---------------------------------------------------------
  const driveMode = document.createElement('select');
  driveMode.setAttribute('aria-label', 'Drive mode');
  for (const [v, t] of [
    ['screensaver', 'Screensaver'],
    ['arcade', 'Arcade (player car)'],
  ] as const) {
    const opt = document.createElement('option');
    opt.value = v;
    opt.textContent = t;
    driveMode.append(opt);
  }
  driveMode.addEventListener('change', () => {
    interact();
    cb.onChange({ mode: driveMode.value as Settings['mode'] });
  });

  const manualCheck = document.createElement('input');
  manualCheck.type = 'checkbox';
  manualCheck.id = 'setting-manualDrive';
  manualCheck.addEventListener('change', () => {
    interact();
    cb.onChange({ manualDrive: manualCheck.checked });
  });
  const manualLabel = document.createElement('label');
  manualLabel.className = 'check';
  manualLabel.htmlFor = manualCheck.id;
  manualLabel.append(manualCheck, document.createTextNode('Manual drive (arrows)'));

  // Arcade HUD toggles (v3 Phase 10) — only meaningful in arcade mode,
  // so the whole section hides outside it.
  const hudKeys = ['hudSpeedo', 'hudTacho', 'hudMap'] as const;
  const hudLabels: Record<(typeof hudKeys)[number], string> = {
    hudSpeedo: 'Speedometer',
    hudTacho: 'Tachometer',
    hudMap: 'Route map',
  };
  const hudInputs = {} as Record<(typeof hudKeys)[number], HTMLInputElement>;
  const hudChecks = document.createElement('div');
  hudChecks.className = 'checks';
  for (const key of hudKeys) {
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.id = `setting-${key}`;
    input.addEventListener('change', () => {
      interact();
      cb.onChange({ [key]: input.checked } as Partial<Settings>);
    });
    const label = document.createElement('label');
    label.className = 'check';
    label.htmlFor = input.id;
    label.append(input, document.createTextNode(hudLabels[key]));
    hudChecks.append(label);
    hudInputs[key] = input;
  }
  const hudSection = document.createElement('div');
  hudSection.className = 'hud-section';
  const hudTitle = document.createElement('p');
  hudTitle.className = 'hud-title';
  hudTitle.textContent = 'Arcade HUD';
  hudSection.append(hudTitle, hudChecks);

  // Arcade car customisation (player only — hidden outside arcade).
  const carColor = document.createElement('select');
  carColor.setAttribute('aria-label', 'Car colour');
  for (const c of PLAYER_COLORS) {
    const opt = document.createElement('option');
    opt.value = c;
    opt.textContent = c;
    carColor.append(opt);
  }
  carColor.addEventListener('change', () => {
    interact();
    cb.onChange({ carColor: carColor.value });
  });
  const plateInput = document.createElement('input');
  plateInput.type = 'text';
  plateInput.id = 'setting-plate';
  plateInput.setAttribute('aria-label', 'Plate text');
  plateInput.maxLength = PLATE_MAX;
  plateInput.spellcheck = false;
  plateInput.addEventListener('input', () => {
    interact();
    cb.onChange({ plateText: sanitizePlate(plateInput.value) });
  });
  const carSection = document.createElement('div');
  carSection.className = 'hud-section';
  const carTitle = document.createElement('p');
  carTitle.className = 'hud-title';
  carTitle.textContent = 'Arcade car';
  carSection.append(row('Colour', carColor), row('Plate', plateInput));

  // Buttons ---------------------------------------------------------------
  const pauseBtn = document.createElement('button');
  pauseBtn.type = 'button';
  pauseBtn.addEventListener('click', () => {
    interact();
    cb.onPauseToggle();
    pauseBtn.blur();
  });
  const fsBtn = document.createElement('button');
  fsBtn.type = 'button';
  fsBtn.textContent = 'Fullscreen';
  fsBtn.addEventListener('click', () => {
    interact();
    cb.onFullscreen();
    fsBtn.blur();
  });
  const resetBtn = document.createElement('button');
  resetBtn.type = 'button';
  resetBtn.textContent = 'Restore defaults';
  resetBtn.addEventListener('click', () => {
    interact();
    cb.onRestoreDefaults();
    resetBtn.blur();
  });
  const buttons = document.createElement('div');
  buttons.className = 'buttons';
  buttons.append(pauseBtn, fsBtn, resetBtn);

  const rmNote = document.createElement('p');
  rmNote.className = 'rm-note';
  rmNote.hidden = true;
  rmNote.textContent =
    'Your system prefers reduced motion, so the scene starts still. Press Resume (or Space) for full animation.';

  el.append(
    speedRow,
    row('Day length', dayLen),
    row('Time mode', mode),
    scrubRow,
    row('Course', profile),
    row('Track rotation', rotation),
    row('Color theme', theme),
    row('Camera', camera),
    row('Detail', detail),
    row('Target fps', fps),
    row('Traffic', density),
    row('Mode', driveMode),
    manualLabel,
    hudSection,
    carSection,
    checks,
    buttons,
    rmNote,
  );

  // Keep the panel open while the pointer is inside it.
  el.addEventListener('pointerenter', interact);
  el.addEventListener('pointerdown', interact);

  const sync = (s: Settings, paused: boolean): void => {
    const togglesSync = (input: HTMLInputElement, value: boolean): void => {
      input.checked = value;
    };
    speedSlider.value = String(s.speedMultiplier);
    speedReadout.textContent = `${s.speedMultiplier.toFixed(2)}×`;
    dayLen.value = String(s.dayLengthMinutes);
    mode.value = s.clockMode;
    scrub.value = String(Math.round(s.timeMinutes / 5) * 5);
    scrubReadout.textContent = formatClock(s.timeMinutes);
    profile.value = s.course;
    rotation.value = s.trackRotation;
    theme.value = s.theme;
    camera.value = s.camera;
    carColor.value = s.carColor;
    plateInput.value = s.plateText;
    weather.value = s.weather;
    detail.value = s.detail;
    fps.value = String(s.targetFps);
    togglesSync(toggleInputs.stars, s.stars);
    togglesSync(toggleInputs.clouds, s.clouds);
    togglesSync(toggleInputs.cityLights, s.cityLights);
    togglesSync(toggleInputs.crt, s.crt);
    density.value = String(s.trafficDensity);
    driveMode.value = s.mode;
    manualCheck.checked = s.manualDrive;
    hudSection.hidden = s.mode !== 'arcade';
    carSection.hidden = s.mode !== 'arcade';
    hudInputs.hudSpeedo.checked = s.hudSpeedo;
    hudInputs.hudTacho.checked = s.hudTacho;
    hudInputs.hudMap.checked = s.hudMap;
    pauseBtn.textContent = paused ? 'Resume' : 'Pause';
  };

  const setReducedMotionNote = (show: boolean): void => {
    rmNote.hidden = !show;
  };

  return { el, sync, setReducedMotionNote };
}