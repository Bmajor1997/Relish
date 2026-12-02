"""Regression tests for the collection photo integrity checks."""
import importlib.util
import tempfile
import unittest
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location('image_integrity', ROOT / 'scripts/check_image_integrity.py')
checker = importlib.util.module_from_spec(spec)
spec.loader.exec_module(checker)


class ImageIntegrityTests(unittest.TestCase):
    def test_decode_dimensions_and_blank_images(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'photo.jpg'
            Image.new('RGB', (480, 480), 'black').save(path)
            self.assertIn('blank', checker.inspect_image(path))
            Image.new('RGB', (20, 20), 'red').save(path)
            self.assertIn('too small', checker.inspect_image(path))
            image = Image.new('RGB', (480, 480), 'black')
            image.paste('white', (0, 0, 240, 480))
            image.save(path)
            self.assertIsNone(checker.inspect_image(path))
            data = path.read_bytes()
            path.write_bytes(data[:len(data) // 2])
            self.assertIn('cannot decode', checker.inspect_image(path))
            path.write_bytes(b'not an image')
            self.assertIn('cannot decode', checker.inspect_image(path))

    def test_wrong_format_is_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / 'photo.jpg'
            Image.new('RGB', (480, 480), 'black').save(path, format='PNG')
            self.assertEqual(checker.inspect_image(path), 'not a JPEG')


if __name__ == '__main__':
    unittest.main()
