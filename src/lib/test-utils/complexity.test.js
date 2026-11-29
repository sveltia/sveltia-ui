import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { expectLinearTime, RUNS } from './complexity.js';

describe('expectLinearTime', () => {
  /** Time on the fake clock, in nanoseconds. */
  let now = 0n;
  /**
   * How many measurements each input size has had, counted when a call follows one on another size.
   * @type {Map<number, number>}
   */
  let measurements = new Map();
  /** @type {number | undefined} */
  let lastSize;

  /**
   * Make a function that takes the given time on the fake clock instead of running.
   * @param {(size: number, measurement: number) => number} cost Microseconds a call takes on an
   * input of the given size, in the given measurement of that size, counted from 1.
   * @returns {(size: number) => void} Function to measure.
   */
  const stub = (cost) => (size) => {
    if (size !== lastSize) {
      measurements.set(size, (measurements.get(size) ?? 0) + 1);
      lastSize = size;
    }

    now += BigInt(Math.round(cost(size, /** @type {number} */ (measurements.get(size))) * 1000));
  };

  beforeEach(() => {
    now = 0n;
    measurements = new Map();
    lastSize = undefined;
    vi.spyOn(process.hrtime, 'bigint').mockImplementation(() => now);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should pass a function that takes linear time without measuring a scale again', () => {
    expectLinearTime(
      (size) => size,
      stub((size) => size / 10),
      100,
    );
    expect(measurements.get(200)).toBe(RUNS);
    expect(measurements.get(400)).toBe(RUNS);
    expect(measurements.get(800)).toBe(RUNS);
  });

  it('should pass when the machine is busy through one attempt at a scale', () => {
    // Every measurement of the first attempt at twice the input takes 4 times as long, so the time
    // looks like it grows 8 times
    const run = stub((size, measurement) =>
      size === 200 && measurement <= RUNS ? (size / 10) * 4 : size / 10,
    );

    expectLinearTime((size) => size, run, 100);
    expect(measurements.get(200)).toBe(RUNS * 2);
    expect(measurements.get(400)).toBe(RUNS);
  });

  it('should fail when the machine is busy through both attempts at a scale', () => {
    const run = stub((size) => (size === 200 ? (size / 10) * 4 : size / 10));

    expect(() => expectLinearTime((size) => size, run, 100)).toThrow(
      'Time grew 8.0× for 2× the input (8.0× on the first attempt)',
    );
    expect(measurements.get(200)).toBe(RUNS * 2);
  });

  it('should give up on a function that takes exponential time on both attempts', () => {
    // Twice the input takes 2^25 times as long, far past the time after which a scale gives up, but
    // not so long that the fake clock loses the precision to time the base input afterwards
    const run = stub((size) => 10 * 2 ** ((size - 100) / 4));

    expect(() => expectLinearTime((size) => size, run, 100)).toThrow('for 2× the input');
    // Each attempt stops after its first measurement of the larger input
    expect(measurements.get(200)).toBe(2);
    expect(measurements.has(400)).toBe(false);
  });

  it('should fail a function that takes quadratic time on both attempts', () => {
    expect(() =>
      expectLinearTime(
        (size) => size,
        stub((size) => (size * size) / 1000),
        100,
      ),
    ).toThrow('Time grew 16.0× for 4× the input (16.0× on the first attempt)');
    expect(measurements.get(200)).toBe(RUNS);
    expect(measurements.get(400)).toBe(RUNS * 2);
    expect(measurements.has(800)).toBe(false);
  });
});
