import importlib.util
from pathlib import Path
import unittest
from unittest.mock import patch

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

    def test_launcher_anr_is_closed_but_application_anr_fails(self):
        xml = '<hierarchy><node text="Quickstep isn\'t responding"/><node package="android" resource-id="android:id/aerr_close" bounds="[70,1143][1010,1269]"/></hierarchy>'
        with patch.object(smoke, "adb") as adb:
            self.assertTrue(smoke.dismiss_launcher_anr(xml))
            adb.assert_called_once_with("shell", "input", "tap", "540", "1206")
        with patch.object(smoke, "adb") as adb:
            with self.assertRaises(RuntimeError):
                smoke.dismiss_launcher_anr(xml.replace("Quickstep", "Relish"))
            adb.assert_not_called()
        self.assertFalse(smoke.dismiss_launcher_anr('<hierarchy><node text="Get started"/></hierarchy>'))

    def test_intercepted_welcome_tap_retries_without_accepting_the_wrong_screen(self):
        welcome = '<hierarchy><node content-desc="Get started" bounds="[10,20][30,60]"/></hierarchy>'
        samples = '<hierarchy><node text="See it work"/></hierarchy>'
        dumps = iter((welcome, samples))

        def adb_result(*args):
            return next(dumps) if args[:2] == ("shell", "cat") else ""

        with patch.object(smoke, "adb", side_effect=adb_result) as adb, patch.object(smoke.Path, "write_text"), patch.object(smoke.time, "sleep"):
            node = smoke.wait_for("See it work", "samples", retry_control="Get started")
            self.assertEqual(node.get("text"), "See it work")
            taps = [call for call in adb.call_args_list if call.args[:3] == ("shell", "input", "tap")]
            self.assertEqual(len(taps), 1)

        with patch.object(smoke, "adb", return_value=welcome), patch.object(smoke.Path, "write_text"), patch.object(smoke.time, "sleep"):
            with self.assertRaises(RuntimeError):
                smoke.wait_for("See it work", "samples", retry_control="Get started")


if __name__ == "__main__":
    unittest.main()
