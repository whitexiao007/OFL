const REAR_WIDTH = 0.115 / 0.133;
const SIDE_WIDTH = 0.076 / 0.133;

export function mistProfile(portIndex, speed, out) {
  const validIndex = Number.isInteger(portIndex);
  const side = validIndex && (portIndex === 4 || portIndex === 5);
  const rear = validIndex && portIndex >= 6 && portIndex <= 9;
  out.strength = 0;
  out.length = 0;
  out.width = side ? SIDE_WIDTH : rear ? REAR_WIDTH : 0;
  out.bend = 0;
  if ((!side && !rear) || !Number.isFinite(speed) || speed <= 1) return out;

  const u = speed - 1;
  out.strength = 1 - Math.exp(-u / 40);
  out.length = Math.min(3.4, 3.2 * (u / (u + (side ? 68.7 : 60.77))));
  if (side) out.bend = Math.min(0.45, 13 * (out.length / speed));
  return out;
}
