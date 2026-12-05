/**
 * Minimal settings affordance (Phase 1 scope). The full keyboard-operable
 * panel arrives in Phase 5; for now this provides the speed control and
 * pause toggle required by the Phase 1 milestone, hidden behind a pointer
 * reveal with a 3s auto-hide (handled by the app).
 */

import { SPEED } from '../config';

export interface SettingsCallbacks {
  onSpeedMultiplier(multiplier: number): void;
  onPauseChange(paused: boolean): void;
}

export interface SettingsPanel {
  el: HTMLElement;
  /** Reflect external state changes (e.g. Space key) into the controls. */
  sync(paused: boolean, speedMultiplier: number): void;
}

export function createSettingsPanel(callbacks: SettingsCallbacks): SettingsPanel {
  const el = document.createElement('div');
  el.id = 'settings-panel';
  el.setAttribute('role', 'group');
  el.setAttribute('aria-label', 'Playback settings');

  const speedRow = document.createElement('label');
  speedRow.className = 'row';
  const speedLabel = document.createElement('span');
  speedLabel.textContent = 'Speed';
  const speedValue = document.createElement('output');
  speedValue.textContent = `${SPEED.minMultiplier}–${SPEED.maxMultiplier}`;
  const slider = document.createElement('input');
  slider.type = 'range';
  slider.min = String(SPEED.minMultiplier);
  slider.max = String(SPEED.maxMultiplier);
  slider.step = '0.05';
  slider.value = '1';
  slider.setAttribute('aria-label', 'Speed multiplier');
  const readout = document.createElement('span');
  readout.className = 'readout';
  readout.textContent = '1.00×';
  slider.addEventListener('input', () => {
    const m = Number(slider.value);
    readout.textContent = `${m.toFixed(2)}×`;
    callbacks.onSpeedMultiplier(m);
  });
  speedRow.append(speedLabel, readout);
  speedRow.append(slider);

  const pauseBtn = document.createElement('button');
  pauseBtn.type = 'button';
  pauseBtn.textContent = 'Pause';
  pauseBtn.addEventListener('click', () => {
    const paused = pauseBtn.textContent === 'Pause';
    pauseBtn.textContent = paused ? 'Resume' : 'Pause';
    callbacks.onPauseChange(paused);
    pauseBtn.blur();
  });

  el.append(speedRow, pauseBtn);

  const sync = (paused: boolean, speedMultiplier: number): void => {
    pauseBtn.textContent = paused ? 'Resume' : 'Pause';
    slider.value = String(speedMultiplier);
    readout.textContent = `${speedMultiplier.toFixed(2)}×`;
  };

  return { el, sync };
}