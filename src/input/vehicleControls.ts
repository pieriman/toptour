import type { ControlInput } from '../physics/vehiclePhysics';
import {
  DISCONNECTED_GAMEPAD_STATUS,
  KEYBOARD_BRAKE_CONFIG,
  KEYBOARD_THROTTLE_CONFIG,
  readStandardGamepadFrame,
  stepKeyboardPedal,
  type GamepadStatus,
} from './gamepadAndInputModel';
import {
  DEFAULT_WHEEL_CONFIG,
  readWheelFrame,
  type WheelCalibrationConfig,
} from './wheelCalibrationModel';

export interface VirtualControlAxes {
  throttle?: number;
  brake?: number;
  steer?: number;
  handbrake?: boolean;
}

export interface VehicleInputCallbacks {
  isSimActive: () => boolean;
  /** Optional check returning true whenever Start/Menu should be allowed to toggle pause */
  canTogglePause?: () => boolean;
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
  onTogglePause?: () => void;
  onCycleShiftMode?: (dir: 1 | -1) => void;
  onRequestManualShift?: () => void;
  onGamepadStatusChange?: (status: GamepadStatus) => void;
  onWheelStatusChange?: (status: { connected: boolean; active: boolean; label: string }) => void;
  onFirstInteraction?: () => void;
}

/**
 * Decoupled vehicle command collector.
 * Combines progressive foot-curve keyboard controls (with Shift 50% modifier),
 * continuous W3C Gamepad API polling (Xbox / Xbox Edge / PlayStation DualShock / DualSense),
 * and mobile touch/gyroscope hooks without altering physics or 3D scene code.
 */
export class VehicleInputManager {
  private keysDown = new Set<string>();
  private virtualAxes: VirtualControlAxes = {};
  private gyroSteer: number | null = null;
  private kbThrottleValue = 0;
  private kbBrakeValue = 0;
  private prevGamepadButtons: boolean[] = [];
  private prevWheelButtons: boolean[] = [];
  private wheelConfig: WheelCalibrationConfig = DEFAULT_WHEEL_CONFIG;
  private lastWheelStatus = { connected: false, active: false, label: '' };
  private pendingShiftUp = false;
  private pendingShiftDown = false;
  private hasReceivedGamepadInput = false;
  private lastGamepadStatus: GamepadStatus = DISCONNECTED_GAMEPAD_STATUS;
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
    window.addEventListener('gamepadconnected', this.handleGamepadChange);
    window.addEventListener('gamepaddisconnected', this.handleGamepadChange);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    this.syncGamepadStatusOnly();
  }

  public detach(): void {
    if (!this.attached) return;
    this.attached = false;
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('touchstart', this.handlePointerDown);
    window.removeEventListener('blur', this.clearKeys);
    window.removeEventListener('gamepadconnected', this.handleGamepadChange);
    window.removeEventListener('gamepaddisconnected', this.handleGamepadChange);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    this.keysDown.clear();
    this.kbThrottleValue = 0;
    this.kbBrakeValue = 0;
    this.prevGamepadButtons = [];
    this.hasReceivedGamepadInput = false;
  }

  /** Hook for mobile touch pedals / on-screen steering */
  public setVirtualAxes(axes: VirtualControlAxes): void {
    this.virtualAxes = { ...axes };
  }

  /** Hook for mobile gyroscope tilt steering (-1..+1) */
  public setGyroSteer(steer: number | null): void {
    this.gyroSteer = steer === null ? null : Math.max(-1, Math.min(1, steer));
  }

  public setWheelConfig(config: WheelCalibrationConfig): void {
    this.wheelConfig = config;
    this.prevWheelButtons = [];
    this.syncWheelStatusOnly();
  }

  public getGamepadStatus(): GamepadStatus {
    return this.lastGamepadStatus;
  }

  private emitWheelStatus(connected: boolean, active: boolean, label: string): void {
    if (
      connected !== this.lastWheelStatus.connected ||
      active !== this.lastWheelStatus.active ||
      label !== this.lastWheelStatus.label
    ) {
      this.lastWheelStatus = { connected, active, label };
      this.callbacks.onWheelStatusChange?.(this.lastWheelStatus);
    }
  }

  private syncWheelStatusOnly(): void {
    const wf = readWheelFrame(this.queryBrowserGamepads(), this.wheelConfig, this.prevWheelButtons);
    this.prevWheelButtons = wf.buttonsPressed;
    this.emitWheelStatus(wf.connected, wf.active, wf.gamepadLabel);
  }

  private queryBrowserGamepads(): ReadonlyArray<Gamepad | null> {
    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
      return [];
    }
    try {
      return navigator.getGamepads() ?? [];
    } catch {
      return [];
    }
  }

  private emitGamepadStatus(status: GamepadStatus): void {
    const nextReceiving = Boolean(status.receivingInput);
    const prevReceiving = Boolean(this.lastGamepadStatus.receivingInput);
    if (
      status.connected !== this.lastGamepadStatus.connected ||
      status.kind !== this.lastGamepadStatus.kind ||
      status.label !== this.lastGamepadStatus.label ||
      nextReceiving !== prevReceiving
    ) {
      this.lastGamepadStatus = status;
      this.callbacks.onGamepadStatusChange?.(status);
    }
  }

  private syncGamepadStatusOnly(): void {
    const frame = readStandardGamepadFrame(
      this.queryBrowserGamepads(),
      this.prevGamepadButtons
    );
    if (!frame.status.connected) {
      this.hasReceivedGamepadInput = false;
    } else if (frame.anyInputActive) {
      this.hasReceivedGamepadInput = true;
    }
    this.prevGamepadButtons = frame.buttonsPressed;
    this.emitGamepadStatus({
      ...frame.status,
      receivingInput: this.hasReceivedGamepadInput,
    });
  }

  public readControlInput(dtSec = 1 / 60): ControlInput {
    const browserGamepads = this.queryBrowserGamepads();
    const wheelFrame = readWheelFrame(browserGamepads, this.wheelConfig, this.prevWheelButtons);
    this.prevWheelButtons = wheelFrame.buttonsPressed;
    this.emitWheelStatus(wheelFrame.connected, wheelFrame.active, wheelFrame.gamepadLabel);

    // Avoid letting a calibrated wheel also hijack the generic standard-pad reader
    const wheelOwnsDevice = wheelFrame.active;
    const padFrame = readStandardGamepadFrame(
      wheelOwnsDevice ? [] : browserGamepads,
      this.prevGamepadButtons
    );
    if (!padFrame.status.connected) {
      this.hasReceivedGamepadInput = false;
    } else if (padFrame.anyInputActive) {
      this.hasReceivedGamepadInput = true;
    }
    this.prevGamepadButtons = padFrame.buttonsPressed;
    this.emitGamepadStatus({
      ...padFrame.status,
      receivingInput: this.hasReceivedGamepadInput,
    });

    const canPause = this.callbacks.canTogglePause?.() ?? false;
    if ((padFrame.actions.togglePause || wheelFrame.actions.togglePause) && canPause) {
      this.notifyInteraction();
      this.callbacks.onTogglePause?.();
    }

    if (!this.callbacks.isSimActive()) {
      this.kbThrottleValue = 0;
      this.kbBrakeValue = 0;
      this.pendingShiftUp = false;
      this.pendingShiftDown = false;
      return { throttle: 0, brake: 0, steer: 0, handbrake: false };
    }

    if (
      padFrame.analogPedalsActive ||
      padFrame.analogSteerActive ||
      padFrame.handbrake ||
      padFrame.actions.toggleCamera ||
      padFrame.actions.rightVehicle ||
      padFrame.actions.resetVehicle ||
      padFrame.actions.toggleHeadlights ||
      padFrame.actions.cycleWipers ||
      padFrame.actions.toggleHud ||
      padFrame.actions.cycleShiftModeNext ||
      padFrame.actions.cycleShiftModePrev ||
      wheelFrame.anyInputActive
    ) {
      this.notifyInteraction();
    }

    if (padFrame.actions.toggleCamera || wheelFrame.actions.toggleCamera) {
      this.callbacks.onToggleCamera?.();
    }
    if (padFrame.actions.rightVehicle || wheelFrame.actions.rightVehicle) {
      this.callbacks.onRightVehicle?.();
    }
    if (padFrame.actions.resetVehicle) this.callbacks.onResetVehicle?.();
    if (padFrame.actions.toggleHeadlights) this.callbacks.onToggleHeadlights?.();
    if (padFrame.actions.cycleWipers) this.callbacks.onCycleWipers?.();
    if (padFrame.actions.toggleHud) this.callbacks.onToggleHud?.();
    if (padFrame.actions.cycleShiftModeNext) this.callbacks.onCycleShiftMode?.(1);
    else if (padFrame.actions.cycleShiftModePrev) this.callbacks.onCycleShiftMode?.(-1);

    const shiftUp = this.pendingShiftUp || wheelFrame.actions.shiftUp;
    const shiftDown = this.pendingShiftDown || wheelFrame.actions.shiftDown;
    this.pendingShiftUp = false;
    this.pendingShiftDown = false;
    if (shiftUp || shiftDown) {
      this.callbacks.onRequestManualShift?.();
    }

    const kbThrottlePressed = this.keysDown.has('KeyW') || this.keysDown.has('ArrowUp');
    const kbBrakePressed = this.keysDown.has('KeyS') || this.keysDown.has('ArrowDown');
    const precisionModifier =
      this.keysDown.has('ShiftLeft') || this.keysDown.has('ShiftRight');

    this.kbThrottleValue = stepKeyboardPedal(
      this.kbThrottleValue,
      kbThrottlePressed,
      dtSec,
      KEYBOARD_THROTTLE_CONFIG,
      precisionModifier
    );
    this.kbBrakeValue = stepKeyboardPedal(
      this.kbBrakeValue,
      kbBrakePressed,
      dtSec,
      KEYBOARD_BRAKE_CONFIG,
      precisionModifier
    );

    const kbLeft = this.keysDown.has('KeyA') || this.keysDown.has('ArrowLeft') ? 1 : 0;
    const kbRight = this.keysDown.has('KeyD') || this.keysDown.has('ArrowRight') ? 1 : 0;
    const kbSteer = kbRight - kbLeft;
    const kbHandbrake = this.keysDown.has('Space');

    const touchThrottle = Math.max(0, Math.min(1, this.virtualAxes.throttle ?? 0));
    const touchBrake = Math.max(0, Math.min(1, this.virtualAxes.brake ?? 0));

    const wheelThrottle = wheelFrame.active ? wheelFrame.throttle : 0;
    const wheelBrake = wheelFrame.active ? wheelFrame.brake : 0;

    const throttle = Math.max(this.kbThrottleValue, touchThrottle, padFrame.throttle, wheelThrottle);
    const brake = Math.max(this.kbBrakeValue, touchBrake, padFrame.brake, wheelBrake);
    const wheelControlsPedals =
      wheelFrame.active &&
      wheelThrottle >= this.kbThrottleValue &&
      wheelBrake >= this.kbBrakeValue &&
      wheelThrottle >= touchThrottle &&
      wheelBrake >= touchBrake;
    const padControlsPedals =
      !wheelControlsPedals &&
      padFrame.throttle >= this.kbThrottleValue &&
      padFrame.brake >= this.kbBrakeValue &&
      padFrame.throttle >= touchThrottle &&
      padFrame.brake >= touchBrake;
    const analogPedals =
      wheelControlsPedals ||
      (padControlsPedals &&
        (padFrame.analogPedalsActive ||
          (padFrame.status.connected &&
            this.kbThrottleValue === 0 &&
            this.kbBrakeValue === 0 &&
            touchThrottle === 0 &&
            touchBrake === 0)));
    const keyboardPedals =
      !analogPedals &&
      (((kbThrottlePressed || this.kbThrottleValue > 0) && this.kbThrottleValue >= touchThrottle) ||
        ((kbBrakePressed || this.kbBrakeValue > 0) && this.kbBrakeValue >= touchBrake));

    let steer = kbSteer;
    let analogSteer = false;
    let wheelDirectSteer = false;
    if (wheelFrame.active && steer === 0) {
      steer = wheelFrame.steer;
      analogSteer = true;
      wheelDirectSteer = true;
    } else if (steer === 0 && padFrame.analogSteerActive) {
      steer = padFrame.steer;
      analogSteer = true;
    } else if (steer === 0 && typeof this.virtualAxes.steer === 'number') {
      steer = Math.max(-1, Math.min(1, this.virtualAxes.steer));
    } else if (steer === 0 && this.gyroSteer !== null) {
      steer = this.gyroSteer;
    }

    const handbrake =
      kbHandbrake ||
      Boolean(this.virtualAxes.handbrake) ||
      padFrame.handbrake ||
      (wheelFrame.active && wheelFrame.handbrake);

    return {
      throttle,
      brake,
      steer,
      handbrake,
      analogSteer,
      wheelDirectSteer,
      wheelRotationDeg: wheelDirectSteer ? this.wheelConfig.rotationDeg : undefined,
      analogPedals,
      keyboardPedals,
      shiftUp,
      shiftDown,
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

  private handleGamepadChange = (): void => {
    this.syncGamepadStatusOnly();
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
      } else if (code === 'KeyE') {
        this.pendingShiftUp = true;
      } else if (code === 'KeyQ') {
        this.pendingShiftDown = true;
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
    this.kbThrottleValue = 0;
    this.kbBrakeValue = 0;
    this.pendingShiftUp = false;
    this.pendingShiftDown = false;
  };

  private handleVisibilityChange = (): void => {
    if (document.hidden) {
      this.clearKeys();
    }
  };
}
