import importlib.util
from pathlib import Path
import unittest
from unittest.mock import patch
import xml.etree.ElementTree as ET


def load(name, file):
    spec = importlib.util.spec_from_file_location(name, Path(__file__).resolve().parents[1] / "security" / file)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


smoke = load("smoke_ui", "android-smoke-ui.py")
device = load("android_device", "android_device.py")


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

    def test_journeys_close_a_stuck_android_app_but_never_relish(self):
        def answer(app):
            root = ET.fromstring(f"""<hierarchy><node text="{app} isn't responding" bounds="[0,0][9,9]"/>
                <node resource-id="android:id/aerr_close" bounds="[0,10][20,30]"/>
                <node resource-id="android:id/aerr_wait" bounds="[0,50][20,70]"/></hierarchy>""")
            with patch.object(device, "shell") as shell, patch("builtins.print"):
                self.assertTrue(device.answer_android(root))
            return shell.call_args.args[0]

        self.assertEqual(answer("Quickstep"), "input swipe 10 20 10 20 100")
        self.assertEqual(answer("System UI"), "input swipe 10 60 10 60 100")
        with self.assertRaises(AssertionError):
            answer("Relish")

    def test_typing_never_sends_two_letters_r_together(self):
        """Two in quick succession reload a development build, even while a person types in a pop-up."""
        for text in ("Wrong-password-1", "Harry RR, 2 pears"):
            with self.subTest(text=text), patch.object(device, "shell") as shell, patch.object(device.time, "sleep") as sleep:
                device.type_line(text)
                parts = [call.args[0].removeprefix("input text '").removesuffix("'") for call in shell.call_args_list]
                self.assertEqual("".join(parts).replace("%s", " "), text)
                self.assertLessEqual(max(part.lower().count("r") for part in parts), 1)
                self.assertEqual(sleep.call_count, len(parts))
                self.assertGreater(min(call.args[0] for call in sleep.call_args_list), 0.2)


if __name__ == "__main__":
    unittest.main()
