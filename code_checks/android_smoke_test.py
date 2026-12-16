import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location("smoke_ui", Path(__file__).resolve().parents[1] / "security/android-smoke-ui.py")
smoke = importlib.util.module_from_spec(spec)
spec.loader.exec_module(smoke)


class SmokeControlsTest(unittest.TestCase):
    def test_exact_accessible_control_and_visible_bounds(self):
        xml = '<hierarchy><node text="Get started later" bounds="[0,0][5,5]"/><node content-desc="Get started" bounds="[10,20][30,60]"/></hierarchy>'
        self.assertEqual(smoke.tap_point(smoke.find_node(xml, "Get started")), ("20", "40"))
        self.assertIsNone(smoke.find_node(xml, "Ingredients"))

    def test_hidden_or_malformed_controls_do_not_produce_taps(self):
        for bounds in ("", "[0,0][0,0]", "[30,20][10,60]", "nonsense"):
            with self.subTest(bounds=bounds), self.assertRaises(ValueError):
                smoke.tap_point({"bounds": bounds})


if __name__ == "__main__":
    unittest.main()
