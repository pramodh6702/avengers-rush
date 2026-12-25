import { SCREENS } from '../core/screenState.js';

/**
 * Binds the title overlay's Start Game button and the in-game Title button.
 * Visibility is driven exclusively by the current ScreenState value.
 */
export function createTitleScreen({
  root,
  startButton,
  gameUi,
  backButton,
  onStart,
  onBackToTitle,
}) {
  if (!root || !startButton || !gameUi || !backButton) {
    throw new Error('Title screen elements are missing from the page');
  }
  if (typeof onStart !== 'function' || typeof onBackToTitle !== 'function') {
    throw new TypeError('Title screen callbacks must be functions');
  }

  const handleStart = () => onStart();
  const handleBack = () => onBackToTitle();
  startButton.addEventListener('click', handleStart);
  backButton.addEventListener('click', handleBack);

  let renderedScreen = null;

  return {
    sync(screen, { moveFocus = true } = {}) {
      if (screen !== SCREENS.TITLE && screen !== SCREENS.GAME) {
        throw new RangeError(`Unknown screen: ${String(screen)}`);
      }
      if (screen === renderedScreen) return;
      renderedScreen = screen;

      const isTitle = screen === SCREENS.TITLE;
      root.hidden = !isTitle;
      gameUi.hidden = isTitle;

      if (moveFocus) {
        const focusTarget = isTitle ? startButton : backButton;
        focusTarget.focus({ preventScroll: true });
      }
    },

    destroy() {
      startButton.removeEventListener('click', handleStart);
      backButton.removeEventListener('click', handleBack);
      renderedScreen = null;
    },
  };
}
