// After the first letter in a new text box, React Native 0.88 offers the box the text that it already shows. The two
// differ only in marks nobody sees, but React Native writes the text again, and iOS then forgets a letter that is on its
// way: "French" became "Fench" in about one of 30 tries. While someone types in a one-line box, only the letters count,
// which is how React Native itself already compares them for Korean, dictation and passwords.
// `tests/steadyTyping.test.ts` fails when React Native changes the parts used here.
#import <UIKit/UIKit.h>
#import <objc/runtime.h>

@interface SteadyTyping : NSObject
@end

@implementation SteadyTyping

+ (void)load
{
  Class view = NSClassFromString(@"RCTTextInputComponentView");
  SEL name = NSSelectorFromString(@"_textOf:equals:");
  Method method = class_getInstanceMethod(view, name);
  Ivar box = class_getInstanceVariable(view, "_backedTextInputView");
  if (!method || !box) return;

  BOOL (*same)(id, SEL, NSAttributedString *, NSAttributedString *) = (void *)method_getImplementation(method);
  method_setImplementation(
      method, imp_implementationWithBlock(^BOOL(id me, NSAttributedString *offered, NSAttributedString *shown) {
        if (same(me, name, offered, shown)) return YES;
        UITextField *field = object_getIvar(me, box);
        return [field isKindOfClass:UITextField.class] && field.isFirstResponder &&
            [offered.string isEqualToString:shown.string];
      }));
}

@end
