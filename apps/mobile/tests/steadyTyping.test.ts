import { existsSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";

// modules/steady-typing changes how React Native's own text box compares two texts. It does nothing when these parts are
// gone or renamed, so an update of React Native has to look at the missing letter again. Whether the change works is
// tested on an iPhone simulator: security/steady_typing_test.m.
it("finds the parts of React Native's text box that keep a typed letter from getting lost", () => {
  const box = readFileSync("node_modules/react-native/React/Fabric/Mounting/ComponentViews/TextInput/RCTTextInputComponentView.mm", "utf8");
  const fix = readFileSync("modules/steady-typing/ios/SteadyTyping.m", "utf8");
  expect(box).toContain("@implementation RCTTextInputComponentView");
  expect(box).toContain("- (BOOL)_textOf:(NSAttributedString *)newText equals:(NSAttributedString *)oldText");
  expect(box).toMatch(/UIView<RCTBackedTextInputViewProtocol> \*_backedTextInputView;/);
  expect(box).toContain("if ([self _textOf:attributedString equals:_backedTextInputView.attributedText]) {");
  for (const part of ['@"RCTTextInputComponentView"', '@"_textOf:equals:"', '"_backedTextInputView"']) expect(fix).toContain(part);
  expect(existsSync("modules/steady-typing/expo-module.config.json")).toBe(true);
});
