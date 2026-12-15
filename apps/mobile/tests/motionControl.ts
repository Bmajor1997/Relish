import { vi } from "vitest";
export const motion_mock = {
  reduced: false,
  active: vi.fn(),
  spring: vi.fn(),
  delay: vi.fn(),
  timing: vi.fn(),
  repeat: vi.fn(),
  cancel: vi.fn(),
};
