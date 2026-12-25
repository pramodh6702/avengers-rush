/**
 * Instructions screen component.
 * 
 * Displays the game controls and gameplay instructions.
 * Visibility is driven exclusively by the current ScreenState value.
 */

import { SCREENS } from '../core/screenState.js';

/**
 * Binds the instructions screen overlay and its Back to Title button.
 * 
 * @param {Object} options - Configuration options
 * @param {HTMLElement} root - The overlay container element
 * @param {HTMLElement} backButton - The button to return to title
 * @param {Function} onBack - Callback when back is clicked
 * @param {Function} onShow - Optional callback when screen becomes visible
 * @param {Function} onHide - Optional callback when screen is hidden
 */
export function createInstructionsScreen({
  root,
  backButton,
  onBack,
  onShow,
  onHide,
}) {
  if (!root || !backButton) {
    throw new Error('Instructions screen elements are missing from the page');
  }
  if (typeof onBack !== 'function') {
    throw new TypeError('Instructions screen callback must be a function');
  }

  const handleBack = () => onBack();

  backButton.addEventListener('click', handleBack);

  let renderedScreen = null;

  return {
    sync(screen, { moveFocus = true } = {}) {
      if (screen !== SCREENS.INSTRUCTIONS) {
        throw new RangeError(`Unknown screen: ${String(screen)}`);
      }
      if (screen === renderedScreen) return;
      renderedScreen = screen;

      const isInstructions = screen === SCREENS.INSTRUCTIONS;
      root.hidden = !isInstructions;

      if (moveFocus) {
        const focusTarget = isInstructions ? backButton : null;
        if (focusTarget) {
          focusTarget.focus({ preventScroll: true });
        }
      }
    },

    destroy() {
      backButton.removeEventListener('click', handleBack);
      renderedScreen = null;
    },
  };
}