// Keyboard + mouse input for the FPV drone. The mouse steers (pointer offset from
// the centre of the screen is yaw + climb), keys work too: W/S throttle, A/D or
// arrows steer, Shift boost, Space airbrake, P pause, R restart, M mute.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_RESTART = 4;
export const ACTION_MUTE = 8;

export function createInput(canvas) {
  const keys = new Set();
  let actions = 0;
  // Mouse steer: -1..1 in each axis, eased back to 0 when the pointer leaves.
  let mouseX = 0;
  let mouseY = 0;
  let mouseActive = false;
  let pointerLocked = false;

  function onKeyDown(event) {
    if (event.repeat) return;
    keys.add(event.code);
    if (event.code === 'Space' || event.code === 'Enter') actions |= ACTION_CONFIRM;
    if (event.code === 'KeyP' || event.code === 'Escape') actions |= ACTION_PAUSE;
    if (event.code === 'KeyR') actions |= ACTION_RESTART;
    if (event.code === 'KeyM') actions |= ACTION_MUTE;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) {
      event.preventDefault();
    }
  }
  function onKeyUp(event) {
    keys.delete(event.code);
  }
  function onMouseMove(event) {
    if (!pointerLocked) return;
    mouseX = Math.max(-1, Math.min(1, mouseX + event.movementX / 260));
    mouseY = Math.max(-1, Math.min(1, mouseY + event.movementY / 220));
    mouseActive = true;
  }
  function onClick() {
    if (!pointerLocked && canvas.requestPointerLock) {
      try {
        canvas.requestPointerLock();
      } catch {
        // Pointer lock is a nicety; the mouse still steers without it.
      }
    }
  }
  function onLockChange() {
    pointerLocked = document.pointerLockElement === canvas;
    if (!pointerLocked) {
      mouseX = 0;
      mouseY = 0;
    }
  }
  function onBlur() {
    keys.clear();
    mouseX = 0;
    mouseY = 0;
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('mousemove', onMouseMove);
  window.addEventListener('blur', onBlur);
  document.addEventListener('pointerlockchange', onLockChange);
  canvas.addEventListener('click', onClick);

  // Steering input for this frame: mouse when it has moved, else arrow keys.
  function steer() {
    let yaw = 0;
    let climb = 0;
    if (mouseActive) {
      yaw = mouseX;
      climb = -mouseY;
      // The stick recentres itself slowly so the drone stops turning.
      mouseX *= 0.94;
      mouseY *= 0.94;
      if (Math.abs(mouseX) < 0.02) mouseX = 0;
      if (Math.abs(mouseY) < 0.02) mouseY = 0;
    }
    if (keys.has('ArrowLeft') || keys.has('KeyA')) yaw -= 1;
    if (keys.has('ArrowRight') || keys.has('KeyD')) yaw += 1;
    if (keys.has('ArrowUp')) climb += 1;
    if (keys.has('ArrowDown')) climb -= 1;
    return {
      yaw: Math.max(-1, Math.min(1, yaw)),
      climb: Math.max(-1, Math.min(1, climb)),
    };
  }

  return {
    steer,
    get throttleUp() {
      return keys.has('KeyW');
    },
    get throttleDown() {
      return keys.has('KeyS');
    },
    get boost() {
      return keys.has('ShiftLeft') || keys.has('ShiftRight');
    },
    get brake() {
      return keys.has('Space');
    },
    get mouseActive() {
      return mouseActive;
    },
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
  };
}
