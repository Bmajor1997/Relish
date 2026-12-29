// Runs apps/mobile/modules/steady-typing on an iPhone simulator with a stand-in for React Native's text box.
// security/ios-journeys.sh builds and starts it. Without the module, the first check fails.
#import <UIKit/UIKit.h>

@interface TypedField : UITextField
@property BOOL typing;
@end
@implementation TypedField
- (BOOL)isFirstResponder
{
  return self.typing;
}
@end

@interface TypedView : UITextView
@end
@implementation TypedView
- (BOOL)isFirstResponder
{
  return YES;
}
@end

// As in React Native: two texts are the same only when their marks are too.
@interface RCTTextInputComponentView : NSObject {
 @public
  UIView *_backedTextInputView;
}
- (BOOL)_textOf:(NSAttributedString *)offered equals:(NSAttributedString *)shown;
@end
@implementation RCTTextInputComponentView
- (BOOL)_textOf:(NSAttributedString *)offered equals:(NSAttributedString *)shown
{
  return [offered isEqual:shown];
}
@end

static int failed = 0;

static void check(NSString *what, BOOL right)
{
  printf("%s: %s\n", right ? "ok" : "FAILED", what.UTF8String);
  if (!right) failed = 1;
}

int main(void)
{
  @autoreleasepool {
    NSAttributedString *shown = [[NSAttributedString alloc] initWithString:@"F" attributes:@{@"EventEmitter" : @1}];
    NSAttributedString *offered = [[NSAttributedString alloc] initWithString:@"F"];
    NSAttributedString *other = [[NSAttributedString alloc] initWithString:@""];
    TypedField *field = [TypedField new];
    RCTTextInputComponentView *box = [RCTTextInputComponentView new];
    box->_backedTextInputView = field;

    field.typing = YES;
    check(@"the same letters are not written again while someone types", [box _textOf:offered equals:shown]);
    check(@"another text is still written while someone types", ![box _textOf:other equals:shown]);
    field.typing = NO;
    check(@"a new look is still written when nobody types", ![box _textOf:offered equals:shown]);
    check(@"equal texts stay equal", [box _textOf:shown equals:shown]);
    box->_backedTextInputView = [TypedView new];
    check(@"a box of several lines is left as it was", ![box _textOf:offered equals:shown]);
  }
  return failed;
}
