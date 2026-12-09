import { useEffect, useRef } from 'react';
import type { MoveAction } from '@common/types';
import { soundEngine } from '@client/audio/SoundEngine';
import { socketActions } from '@client/services/socketClient';
import { useSettingsStore } from '@client/store/settingsStore';

interface UseTetrisInputOptions {
  enabled: boolean;
  modalOpen: boolean;
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

function playSfxForAction(action: MoveAction): void {
  switch (action) {
    case 'LEFT':
    case 'RIGHT':
      soundEngine.playMove();
      break;
    case 'DOWN':
      soundEngine.playSoftDrop();
      break;
    case 'DROP':
      soundEngine.playHardDrop();
      break;
    case 'ROT_CW':
    case 'ROT_CCW':
    case 'ROT_180':
      soundEngine.playRotate();
      break;
    case 'HOLD':
      soundEngine.playHold();
      break;
  }
}

export function useTetrisInput({ enabled, modalOpen }: UseTetrisInputOptions): void {
  const settings = useSettingsStore();
  const stateRef = useRef({
    leftDown: false,
    rightDown: false,
    downDown: false,
    activeHoriz: null as 'LEFT' | 'RIGHT' | null,
    horizHeldMs: 0,
    horizArrAccMs: 0,
    downArrAccMs: 0,
  });

  useEffect(() => {
    const dispatchMove = (action: MoveAction) => {
      socketActions.sendMove(action);
      playSfxForAction(action);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (!enabled || modalOpen || isEditableElement(e.target)) {
        return;
      }

      const kb = useSettingsStore.getState().keyBindings;
      const code = e.code;

      const isLeft = code === kb.left;
      const isRight = code === kb.right;
      const isDown = code === kb.down;
      const isDrop = code === kb.drop;
      const isRotCw = code === kb.rotCw || code === 'KeyX';
      const isRotCcw = code === kb.rotCcw;
      const isRot180 = code === kb.rot180;
      const isHold = code === kb.hold || code === 'ShiftLeft' || code === 'KeyS';

      if (isLeft || isRight || isDown || isDrop || isRotCw || isRotCcw || isRot180 || isHold) {
        e.preventDefault();
      } else {
        return;
      }

      if (e.repeat) {
        return;
      }

      soundEngine.unlock();
      const st = stateRef.current;

      if (isLeft) {
        st.leftDown = true;
        st.activeHoriz = 'LEFT';
        st.horizHeldMs = 0;
        st.horizArrAccMs = 0;
        dispatchMove('LEFT');
      } else if (isRight) {
        st.rightDown = true;
        st.activeHoriz = 'RIGHT';
        st.horizHeldMs = 0;
        st.horizArrAccMs = 0;
        dispatchMove('RIGHT');
      } else if (isDown) {
        st.downDown = true;
        st.downArrAccMs = 0;
        dispatchMove('DOWN');
      } else if (isDrop) {
        dispatchMove('DROP');
      } else if (isRotCw) {
        dispatchMove('ROT_CW');
      } else if (isRotCcw) {
        dispatchMove('ROT_CCW');
      } else if (isRot180) {
        dispatchMove('ROT_180');
      } else if (isHold) {
        dispatchMove('HOLD');
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const kb = useSettingsStore.getState().keyBindings;
      const st = stateRef.current;
      if (e.code === kb.left) {
        st.leftDown = false;
        st.activeHoriz = st.rightDown ? 'RIGHT' : null;
        st.horizHeldMs = 0;
        st.horizArrAccMs = 0;
      } else if (e.code === kb.right) {
        st.rightDown = false;
        st.activeHoriz = st.leftDown ? 'LEFT' : null;
        st.horizHeldMs = 0;
        st.horizArrAccMs = 0;
      } else if (e.code === kb.down) {
        st.downDown = false;
        st.downArrAccMs = 0;
      }
    };

    const onBlur = () => {
      const st = stateRef.current;
      st.leftDown = false;
      st.rightDown = false;
      st.downDown = false;
      st.activeHoriz = null;
      st.horizHeldMs = 0;
      st.horizArrAccMs = 0;
      st.downArrAccMs = 0;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);

    let rafId = 0;
    let lastTime = performance.now();

    const frame = (now: number) => {
      const dt = Math.min(50, now - lastTime);
      lastTime = now;

      if (enabled && !modalOpen) {
        const st = stateRef.current;
        const { dasMs, arrMs, sdfMs } = useSettingsStore.getState();

        if (st.activeHoriz) {
          st.horizHeldMs += dt;
          if (st.horizHeldMs >= dasMs) {
            if (arrMs === 0) {
              for (let i = 0; i < 10; i++) {
                socketActions.sendMove(st.activeHoriz);
              }
            } else {
              st.horizArrAccMs += dt;
              while (st.horizArrAccMs >= arrMs) {
                st.horizArrAccMs -= arrMs;
                dispatchMove(st.activeHoriz);
              }
            }
          }
        }

        if (st.downDown) {
          const interval = Math.max(12, sdfMs);
          st.downArrAccMs += dt;
          while (st.downArrAccMs >= interval) {
            st.downArrAccMs -= interval;
            dispatchMove('DOWN');
          }
        }
      }

      rafId = window.requestAnimationFrame(frame);
    };

    rafId = window.requestAnimationFrame(frame);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [enabled, modalOpen, settings.dasMs, settings.arrMs, settings.sdfMs]);
}
