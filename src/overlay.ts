import { getCurrentWindow } from '@tauri-apps/api/window';
import { PhysicalPosition, PhysicalSize } from '@tauri-apps/api/dpi';
import { register, unregisterAll, isRegistered } from '@tauri-apps/plugin-global-shortcut';

const appWindow = getCurrentWindow();
const STORAGE_KEY_SHORTCUT = 'overlay_custom_shortcut';
const STORAGE_KEY_POS = 'overlay_window_pos';
const STORAGE_KEY_SIZE = 'overlay_window_size';

let isEditMode = true;
let isShortcutActive = false;
let currentShortcut = localStorage.getItem(STORAGE_KEY_SHORTCUT) || 'F8';

function formatShortcutFromEvent(e: KeyboardEvent): string | null {
  const ignoredCodes = [
    'ControlLeft', 'ControlRight',
    'ShiftLeft', 'ShiftRight',
    'AltLeft', 'AltRight',
    'MetaLeft', 'MetaRight',
  ];
  if (ignoredCodes.includes(e.code)) return null;

  const parts: string[] = [];
  if (e.ctrlKey) parts.push('Control');
  if (e.altKey) parts.push('Alt');
  if (e.shiftKey) parts.push('Shift');

  parts.push(e.code);
  return parts.join('+');
}

function updateLockButtonState(): void {
  const btnLock = document.getElementById('btn-lock') as HTMLButtonElement | null;
  if (!btnLock) return;

  btnLock.disabled = !isShortcutActive;
  btnLock.style.opacity = isShortcutActive ? '1' : '0.45';
  btnLock.title = isShortcutActive
    ? ''
    : 'Asigna una tecla válida antes de fijar el overlay';
}

export async function setEditMode(enable: boolean): Promise<void> {
  if (!enable && !isShortcutActive) {
    return;
  }

  isEditMode = enable;
  const box = document.getElementById('overlay-box');
  if (!box) return;

  box.classList.toggle('edit-mode', isEditMode);
  await appWindow.setIgnoreCursorEvents(!isEditMode);
  await appWindow.setResizable(isEditMode);

  if (!isEditMode) {
    const pos = await appWindow.outerPosition();
    const size = await appWindow.innerSize();
    localStorage.setItem(STORAGE_KEY_POS, JSON.stringify({ x: pos.x, y: pos.y }));
    localStorage.setItem(STORAGE_KEY_SIZE, JSON.stringify({ width: size.width, height: size.height }));
  }
}

export async function bindShortcut(shortcut: string): Promise<boolean> {
  const btnBind = document.getElementById('btn-bind-key');

  try {
    await unregisterAll();
    await register(shortcut, (event) => {
      if (event.state === 'Pressed') {
        setEditMode(!isEditMode);
      }
    });

    const active = await isRegistered(shortcut);
    if (!active) {
      throw new Error('El sistema no confirmó el atajo');
    }

    currentShortcut = shortcut;
    isShortcutActive = true;
    localStorage.setItem(STORAGE_KEY_SHORTCUT, shortcut);

    if (btnBind) btnBind.textContent = `Tecla: ${currentShortcut}`;
    updateLockButtonState();
    return true;
  } catch (err) {
    console.error('Error registrando atajo:', err);
    isShortcutActive = false;
    if (btnBind) btnBind.textContent = `Error con ${shortcut} (elige otra)`;
    updateLockButtonState();
    return false;
  }
}

export async function initOverlay(): Promise<void> {
  const savedSize = localStorage.getItem(STORAGE_KEY_SIZE);
  if (savedSize) {
    try {
      const { width, height } = JSON.parse(savedSize);
      if (width >= 300 && height >= 105) {
        await appWindow.setSize(new PhysicalSize(width, height));
      }
    } catch {
      // Ignorar dimensiones inválidas
    }
  }

  const savedPos = localStorage.getItem(STORAGE_KEY_POS);
  if (savedPos) {
    try {
      const { x, y } = JSON.parse(savedPos);
      await appWindow.setPosition(new PhysicalPosition(x, y));
    } catch {
      // Ignorar coordenadas inválidas
    }
  }

  await bindShortcut(currentShortcut);
  await setEditMode(true);

  const btnBind = document.getElementById('btn-bind-key');
  const btnLock = document.getElementById('btn-lock');
  const btnClose = document.getElementById('btn-close');
  const resizeHandle = document.getElementById('resize-handle');

  resizeHandle?.addEventListener('mousedown', async (e) => {
    e.preventDefault();
    e.stopPropagation();
    await appWindow.startResizeDragging('SouthEast');
  });

  btnClose?.addEventListener('click', async () => {
    await appWindow.close();
  });

  btnLock?.addEventListener('click', () => {
    setEditMode(false);
  });

  btnBind?.addEventListener('click', () => {
    btnBind.textContent = 'Presiona una tecla...';
    btnBind.classList.add('listening');

    const handleKeyDown = async (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();

      const formatted = formatShortcutFromEvent(e);
      if (!formatted) return;

      window.removeEventListener('keydown', handleKeyDown, true);
      btnBind.classList.remove('listening');

      await bindShortcut(formatted);
    };

    window.addEventListener('keydown', handleKeyDown, true);
  });
}