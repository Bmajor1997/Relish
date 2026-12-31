import sys
p='apps/mobile/src/camera/CameraSheet.tsx'; s=open(p).read()
def r(a,b):
    global s; assert a in s,a; s=s.replace(a,b,1)
r("  if (!visible && !mounted) return null;\n", "  console.log(`SNAP render visible=${visible} mounted=${mounted}`);\n  if (!visible && !mounted) return null;\n")
r("    if (visible) {\n      slide.setValue(", "    console.log(`SNAP effect visible=${visible} reduce=${reduceMotion}`);\n    if (visible) {\n      slide.setValue(")
r("    ]).start(({ finished }) => {\n", "    ]).start(({ finished }) => {\n      console.log(`SNAP close ended finished=${finished}`);\n")
if sys.argv[1]=='fix':
    r("      if (!finished) return;\n", "      if (!finished || shown.current) return;\n")
    r("    Animated.parallel([\n      Animated.timing(slide, {\n        toValue: reduceMotion ? 0 : height,", "    if (!mounted) return;\n    Animated.parallel([\n      Animated.timing(slide, {\n        toValue: reduceMotion ? 0 : height,")
    r("  useEffect(() => {\n    console.log(`SNAP effect", "  const shown = useRef(visible);\n  useEffect(() => {\n    shown.current = visible;\n    console.log(`SNAP effect")
open(p,'w').write(s)
p='apps/mobile/src/ui/SheetModal.tsx'; s=open(p).read()
r("  if (!visible) return null;\n","  console.log('SNAP SheetModal render');\n  if (!visible) return null;\n")
r("        onShow={on_show}","        onShow={() => { console.log('SNAP modal shown'); on_show?.(); }}")
r("    return () => {\n      release_sheet(id);","    console.log('SNAP sheet claimed', id);\n    return () => {\n      console.log('SNAP sheet released', id);\n      release_sheet(id);")
open(p,'w').write(s)

p='apps/mobile/src/camera/CameraProvider.tsx'; s=open(p).read()
r("    recipe_requests.invalidate();\n    set_open(true);","    console.log('SNAP open_camera');\n    recipe_requests.invalidate();\n    set_open(true);")
open(p,'w').write(s)
