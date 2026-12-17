"""dht11_multi_csv_logger 센서 설정 시험 (센서 · 라즈베리파이 없이): python3 -m unittest -v"""
import importlib
import os
import sys
import types
import unittest

# board · adafruit_dht 는 라즈베리파이에서만 설치되므로 빈 모듈로 대신함
board = types.ModuleType("board")
for gpio in range(2, 28):
    setattr(board, f"D{gpio}", f"D{gpio}")
sys.modules["board"] = board
sys.modules["adafruit_dht"] = types.ModuleType("adafruit_dht")


def load(sensors=None):
    if sensors is None:
        os.environ.pop("SENSORS", None)
    else:
        os.environ["SENSORS"] = sensors
    import dht11_multi_csv_logger as m
    return importlib.reload(m)


class SensorSettingsTest(unittest.TestCase):
    def tearDown(self):
        os.environ.pop("SENSORS", None)

    def test_default_is_one_sensor_on_gpio4(self):
        m = load()
        self.assertEqual([(s.sensor_id, s.gpio_bcm, s.physical_pin, s.board_pin) for s in m.SENSORS],
                         [("dht11_01", 4, 7, "D4")])

    def test_name_and_gpio_from_settings(self):
        m = load("dht11_02:4, dht11_03:17")
        self.assertEqual([(s.sensor_id, s.gpio_bcm, s.physical_pin) for s in m.SENSORS],
                         [("dht11_02", 4, 7), ("dht11_03", 17, 11)])

    def test_gpio_defaults_to_4_and_blanks_are_ignored(self):
        m = load("dht11_05, ,")
        self.assertEqual([(s.sensor_id, s.gpio_bcm) for s in m.SENSORS], [("dht11_05", 4)])


if __name__ == "__main__":
    unittest.main()
