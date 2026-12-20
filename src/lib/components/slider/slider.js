import { getArrowKeys } from '../../services/navigation.js';
import { getMaximumFractionDigits, normalizeStep } from '../../services/number.js';

/**
 * Geometry and keyboard logic behind `<Slider>`, kept apart from the component so the value
 * calculations can be tested without a rendered track.
 */

/**
 * Get the values a thumb can take and where each of them sits along the track.
 * @param {object} options Options.
 * @param {number} options.min Minimum value.
 * @param {number} options.max Maximum value.
 * @param {number} options.step Distance between two values. `1` is used instead if it isn’t a
 * positive number.
 * @param {number} options.barWidth Width of the track in pixels.
 * @returns {{ valueList: number[], positionList: number[] }} Values from `min` to `max` in `step`
 * increments, and the matching pixel offsets from the logical start of the track.
 */
export const getSliderSteps = ({ min, max, step: _step, barWidth }) => {
  // Fall back to `1` for a step that isn’t a positive number: `0` would make the step count
  // infinite, while a negative step would leave no values at all
  const step = normalizeStep(_step);
  const stepRatio = (max - min) / step;
  // Tolerate floating point errors, e.g. `0.3 / 0.1` is `2.9999999999999996`, which would otherwise
  // drop the maximum
  const stepCount = Math.floor(stepRatio + 1e-9) + 1;
  const stepWidth = barWidth / stepRatio;
  const emptyArray = Array.from({ length: stepCount });

  // Round the values to the precision of the minimum and the step, e.g. `3 * 0.1` is
  // `0.30000000000000004`, which would otherwise never match the `0.3` value. `toFixed()` accepts
  // up to 100 digits
  const decimals = Math.min(
    Math.max(getMaximumFractionDigits(min), getMaximumFractionDigits(step)),
    100,
  );

  return {
    valueList: emptyArray.map((_, index) => Number((index * step + min).toFixed(decimals))),
    positionList: emptyArray.map((_, index) => index * stepWidth),
  };
};

/**
 * Convert a physical pointer position into a logical one along the track. The logical position
 * always runs from the minimum value at `0` to the maximum at `barWidth`, so in a right-to-left
 * layout, where the minimum sits on the right, the axis is mirrored. The result is clamped to the
 * track, so a fast drag that overshoots the edge still resolves to the nearest valid position
 * instead of dropping the update.
 * @param {number} physicalX Position in pixels from the left edge of the track.
 * @param {number} barWidth Width of the track in pixels.
 * @param {boolean} rtl Whether the layout is right-to-left.
 * @returns {number} Logical position in pixels.
 */
export const toLogicalX = (physicalX, barWidth, rtl) =>
  Math.min(barWidth, Math.max(0, rtl ? barWidth - physicalX : physicalX));

/**
 * Find the step closest to the given position along the track.
 * @param {number[]} positionList Pixel offset of each step, in ascending order.
 * @param {number} logicalX Logical position in pixels.
 * @returns {number} Index of the nearest step, or `-1` if there are no steps.
 */
export const findNearestStepIndex = (positionList, logicalX) => {
  const fromIndex = positionList.findLastIndex((s) => s <= logicalX);
  const toIndex = positionList.findIndex((s) => logicalX <= s);

  if (fromIndex === -1) {
    return toIndex;
  }

  if (toIndex === -1) {
    return fromIndex;
  }

  const fromDiff = Math.abs(positionList[fromIndex] - logicalX);
  const toDiff = Math.abs(positionList[toIndex] - logicalX);

  return fromDiff < toDiff ? fromIndex : toIndex;
};

/**
 * Get the direction an arrow key moves the thumb in. The vertical keys don’t depend on the layout,
 * while the horizontal ones follow the visual direction of the track, so in a right-to-left layout
 * `ArrowLeft` increases the value.
 * @param {string} key The key pressed.
 * @param {boolean} rtl Whether the layout is right-to-left.
 * @returns {1 | -1 | 0} `1` to increase, `-1` to decrease, `0` if the key doesn’t move the thumb.
 */
export const getSliderKeyDirection = (key, rtl) => {
  // Only the horizontal keys are mirrored; `ArrowUp` increases the value, unlike in a list
  const { prevKey, nextKey } = getArrowKeys('horizontal', rtl);

  if (key === 'ArrowUp' || key === nextKey) {
    return 1;
  }

  if (key === 'ArrowDown' || key === prevKey) {
    return -1;
  }

  return 0;
};

/**
 * Get the step index a key moves the thumb to, per the APG Slider pattern: the arrow keys move by
 * one step, Page Up/Down by a tenth of the range, and Home/End jump to either end. Without a value,
 * End goes to the last step and the other keys to the first one.
 * @param {object} options Options.
 * @param {string} options.key The key pressed.
 * @param {boolean} options.rtl Whether the layout is right-to-left.
 * @param {number | null} options.currentIndex Index of the current step, or `null` if the thumb has
 * no value.
 * @param {number} options.length Number of steps.
 * @returns {number} Target index, clamped to the range, or `-1` if the key doesn’t move the thumb
 * or the thumb is already where the key would take it.
 */
export const getSliderKeyTargetIndex = ({ key, rtl, currentIndex, length }) => {
  const lastIndex = length - 1;
  const page = Math.max(1, Math.round(length / 10));
  const fromIndex = currentIndex ?? 0;
  /** @type {number} */
  let index;

  if (key === 'Home') {
    index = 0;
  } else if (key === 'End') {
    index = lastIndex;
  } else if (key === 'PageUp') {
    index = fromIndex + page;
  } else if (key === 'PageDown') {
    index = fromIndex - page;
  } else {
    const direction = getSliderKeyDirection(key, rtl);

    if (!direction) {
      return -1;
    }

    index = fromIndex + direction;
  }

  // `lastIndex` is `-1` if there are no steps, so there’s nowhere to go
  if (currentIndex === null) {
    return key === 'End' ? lastIndex : Math.min(0, lastIndex);
  }

  index = Math.min(lastIndex, Math.max(0, index));

  return index === currentIndex ? -1 : index;
};

/**
 * Clamp the step a thumb of a multi-thumb slider moves to, so it stops one step short of the other
 * thumb instead of crossing or landing on it. A move that overshoots, like Home on the second thumb
 * or a fast drag past the other thumb, still brings the thumb as close as it can get.
 * @param {object} options Options.
 * @param {number} options.valueIndex Index of the thumb being moved, `0` or `1`.
 * @param {number} options.index Index of the step the thumb would move to.
 * @param {number[]} options.positionList Pixel offset of each step, in ascending order.
 * @param {number[]} options.sliderPositions Current position of each thumb, in pixels.
 * @returns {number} Index of the step the thumb can move to, or `-1` if there’s no room for it.
 */
export const clampThumbIndex = ({ valueIndex, index, positionList, sliderPositions }) => {
  const otherIndex = findNearestStepIndex(positionList, sliderPositions[valueIndex === 0 ? 1 : 0]);

  const clampedIndex =
    valueIndex === 0 ? Math.min(index, otherIndex - 1) : Math.max(index, otherIndex + 1);

  return clampedIndex < 0 || clampedIndex >= positionList.length ? -1 : clampedIndex;
};

/**
 * Get the step index a key press starts from. A value that sits between two steps, such as `55`
 * with a step of `10`, has no index of its own, so it starts from the step below when the key
 * increases the value and from the step above when it decreases it. That way the first press
 * moves the thumb to the adjacent step in the direction of the key.
 * @param {object} options Options.
 * @param {number[]} options.valueList Values of each step, in ascending order.
 * @param {number} options.value Current value.
 * @param {boolean} options.decreasing Whether the key decreases the value.
 * @returns {number} Index of the current step. It can be `-1` or `valueList.length` for a value
 * below the minimum or above the maximum, so any move brings it back into the range.
 */
export const getSliderCurrentIndex = ({ valueList, value, decreasing }) => {
  const index = valueList.indexOf(value);

  if (index !== -1) {
    return index;
  }

  if (decreasing) {
    const upperIndex = valueList.findIndex((v) => v > value);

    return upperIndex === -1 ? valueList.length : upperIndex;
  }

  return valueList.findLastIndex((v) => v < value);
};

/**
 * Find the thumb of a multi-thumb slider closest to the given position, so a click on the track
 * moves that one. When both thumbs sit at the same spot, the second one is picked for a position
 * after it and the first one otherwise, so the click never has to cross the other thumb.
 * @param {number[]} sliderPositions Current position of each thumb, in pixels.
 * @param {number} logicalX Logical position in pixels.
 * @returns {number} Index of the nearest thumb, `0` or `1`.
 */
export const getNearestThumbIndex = (sliderPositions, logicalX) => {
  const [position0, position1] = sliderPositions;
  const diff0 = Math.abs(position0 - logicalX);
  const diff1 = Math.abs(position1 - logicalX);

  if (diff0 === diff1) {
    return logicalX > position1 ? 1 : 0;
  }

  return diff1 < diff0 ? 1 : 0;
};
