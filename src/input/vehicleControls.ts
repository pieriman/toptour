import type { ControlInput } from '../physics/vehiclePhysics';

export interface VirtualControlAxes {
  throttle?: number;
  brake?: number;
  steer?: number;
  handbrake?: boolean;
}

export interface VehicleInputCallbacks {
  isSimActive: () => boolean;
  onToggleCamera?: () => void;
  onResetVehicle?: () => void;
  onRightVehicle?: () => void;
  onToggleHud?: () => void;
  onToggleMute?: () => void;
  onToggleGarage?: () => void;
  onToggleEnvironment?: () => void;
  onCycleWipers?: () => void;
  onToggleHeadlights?: () => void;
  onToggleAbs?: () => void;
  onToggleTcs?: () => void;
  onToggleEsp?: () => void;
  onFirstInteraction?: () => void;
}

/**
 * Decoupled vehicle command collector.
 * Currently reads PC keyboard controls and exposes virtual touch/gyroscope hooks
 * for future mobile pedal & tilt steering support without altering physics or 3D scene code.
 */
export class VehicleInputManager {
  private keysDown = new Set<string>();
  private virtualAxes: VirtualControlAxes = {};
  private gyroSteer: number | null = null;
  private interacted = false;
  private callbacks: VehicleInputCallbacks;
  private attached = false;

  constructor(callbacks: VehicleInputCallbacks) {
    this.callbacks = callbacks;
  }

  public setCallbacks(callbacks: VehicleInputCallbacks): void {
    this.callbacks = callbacks;
  }

  public attach(): void {
    if (this.attached) return;
    this.attached = true;
    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('pointerdown', this.handlePointerDown, { passive: true });
    window.addEventListener('touchstart', this.handlePointerDown, { passive: true });
    window.addEventListener('blur', this.clearKeys);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
  }

  public detach(): void {
    if (!this.attached) return;
    this.attached = false;
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('touchstart', this.handlePointerDown);
    window.removeEventListener('blur', this.clearKeys);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    this.keysDown.clear();
  }

  /** Hook for future mobile touch pedals / on-screen steering */
  public setVirtualAxes(axes: VirtualControlAxes): void {
    this.virtualAxes = { ...axes };
  }

  /** Hook for future mobile gyroscope tilt steering (-1..+1) */
  public setGyroSteer(steer: number | null): void {
    this.gyroSteer = steer === null ? null : Math.max(-1, Math.min(1, steer));
  }

  public readControlInput(): ControlInput {
    if (!this.callbacks.isSimActive()) {
      return { throttle: 0, brake: 0, steer: 0, handbrake: false };
    }

    const kbThrottle =
      this.keysDown.has('KeyW') || this.keysDown.has('ArrowUp') ? 1 : 0;
    const kbBrake =
      this.keysDown.has('KeyS') || this.keysDown.has('ArrowDown') ? 1 : 0;
    const kbLeft =
      this.keysDown.has('KeyA') || this.keysDown.has('ArrowLeft') ? 1 : 0;
    const kbRight =
      this.keysDown.has('KeyD') || this.keysDown.has('ArrowRight') ? 1 : 0;
    const kbSteer = kbRight - kbLeft;
    const kbHandbrake = this.keysDown.has('Space');

    const throttle = Math.max(kbThrottle, Math.max(0, Math.min(1, this.virtualAxes.throttle ?? 0)));
    const brake = Math.max(kbBrake, Math.max(0, Math.min(1, this.virtualAxes.brake ?? 0)));

    let steer = kbSteer;
    if (steer === 0 && typeof this.virtualAxes.steer === 'number') {
      steer = Math.max(-1, Math.min(1, this.virtualAxes.steer));
    } else if (steer === 0 && this.gyroSteer !== null) {
      steer = this.gyroSteer;
    }

    const handbrake = kbHandbrake || Boolean(this.virtualAxes.handbrake);

    return {
      throttle,
      brake,
      steer,
      handbrake,
    };
  }

  private notifyInteraction(): void {
    if (!this.interacted) {
      this.interacted = true;
    }
    this.callbacks.onFirstInteraction?.();
  }

  private handlePointerDown = (): void => {
    this.notifyInteraction();
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    this.notifyInteraction();
    const code = e.code;

    if (
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'Space'
    ) {
      if (this.callbacks.isSimActive()) {
        e.preventDefault();
      }
    }

    if (!e.repeat && this.callbacks.isSimActive()) {
      if (code === 'KeyC') {
        this.callbacks.onToggleCamera?.();
      } else if (code === 'KeyR') {
        this.callbacks.onResetVehicle?.();
      } else if (code === 'KeyK') {
        this.callbacks.onRightVehicle?.();
      } else if (code === 'KeyH') {
        this.callbacks.onToggleHud?.();
      } else if (code === 'KeyV') {
        this.callbacks.onToggleMute?.();
      } else if (code === 'KeyG') {
        this.callbacks.onToggleGarage?.();
      } else if (code === 'KeyM') {
        this.callbacks.onToggleEnvironment?.();
      } else if (code === 'KeyT') {
        this.callbacks.onCycleWipers?.();
      } else if (code === 'KeyL') {
        this.callbacks.onToggleHeadlights?.();
      } else if (code === 'Digit1') {
        this.callbacks.onToggleAbs?.();
      } else if (code === 'Digit2') {
        this.callbacks.onToggleTcs?.();
      } else if (code === 'Digit3') {
        this.callbacks.onToggleEsp?.();
      }
    }

    this.keysDown.add(code);
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keysDown.delete(e.code);
  };

  private clearKeys = (): void => {
    this.keysDown.clear();
  };

  private handleVisibilityChange = (): void => {
    if (document.hidden) {
      this.keysDown.clear();
    }
  };
}
