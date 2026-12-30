"""Run with: python3 -m unittest discover tests"""
import sys
import unittest
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "recorder"))
import media


class Speech(unittest.TestCase):
    def test_finds_speech_above_background_noise(self):
        levels = [-60.0] * 50 + [-25.0] * 20 + [-60.0] * 100 + [-25.0] * 10 + [-60.0] * 20
        found = media.speech_intervals(levels)
        self.assertEqual([(round(a, 1), round(b, 1)) for a, b in found], [(4.7, 7.3), (16.7, 18.3)])

    def test_silence_has_no_speech(self):
        self.assertEqual(media.speech_intervals([-120.0] * 300), [])
        self.assertEqual(media.speech_intervals([]), [])

    def test_segment_across_a_long_silence_is_split(self):
        # Pieces: 0-2 s came from 10 s, 2.6-4.6 s came from 100 s.
        pieces = [(0.0, 10.0, 2.0), (2.6, 100.0, 2.0)]
        words = [(0.5, 0.9, "hello"), (1.0, 1.5, "there"), (3.0, 3.4, "good"), (3.5, 4.0, "bye")]
        placed = media.place([(0.5, 4.0, "Hello there. Good bye.")], words, pieces)
        self.assertEqual([p["text"] for p in placed], ["Hello there.", "Good bye."])
        self.assertAlmostEqual(placed[0]["start"], 10.5)
        self.assertAlmostEqual(placed[1]["start"], 100.4)

    def test_words_that_start_in_the_silence_between_pieces_are_kept(self):
        # Pieces: 0-2 s came from 10 s, 4-9 s came from 100 s. The line starts at 3.5 s, in the
        # silence, and its words cannot be matched up one to one.
        pieces = [(0.0, 10.0, 2.0), (4.0, 100.0, 5.0)]
        placed = media.place([(3.5, 8.0, "We found out later.")], [(3.5, 8.0, "We")], pieces)
        self.assertEqual([p["text"] for p in placed], ["We found out later."])
        self.assertAlmostEqual(placed[0]["start"], 100.0)
        self.assertAlmostEqual(placed[0]["end"], 104.0)

    def test_no_word_is_ever_lost(self):
        pieces = [(0.0, 10.0, 2.0), (4.0, 100.0, 2.0)]
        words = [(2.3, 2.6, "one"), (2.7, 2.9, "two"), (3.4, 3.6, "three"), (6.5, 6.8, "four")]
        placed = media.place([(2.3, 6.8, "one two three four")], words, pieces)
        self.assertEqual(" ".join(p["text"] for p in placed), "one two three four")
        self.assertTrue(all(p["end"] > p["start"] for p in placed))

    def test_speech_without_any_text_is_reported(self):
        # 600 s of speech taken from 1000 s into the call; the text stops after 200 s of it.
        pieces = [(0.0, 1000.0, 600.0)]
        self.assertEqual(media.untranscribed([(0, 100, "a"), (105, 200, "b")], pieces), [(1200.0, 1600.0)])
        self.assertEqual(media.untranscribed([(300, 600, "a")], pieces), [(1000.0, 1300.0)])
        self.assertEqual(media.untranscribed([], pieces), [(1000.0, 1600.0)])

    def test_short_pauses_in_the_text_are_fine(self):
        segments = [(start, start + 10, "a") for start in range(0, 600, 100)]
        self.assertEqual(media.untranscribed(segments, [(0.0, 0.0, 600.0)]), [])

    def test_echo_of_the_others_is_dropped(self):
        them = [{"start": 10, "end": 14, "text": "Please send me the numbers by Friday."}]
        me = [{"start": 10.2, "end": 14.1, "text": "please send me the numbers by friday"},
              {"start": 15, "end": 17, "text": "Sure, I will send them on Monday."}]
        self.assertEqual([l["text"] for l in media.drop_echo(me, them)], ["Sure, I will send them on Monday."])


class Screenshots(unittest.TestCase):
    def frame(self, value, part=1.0):
        size = media.THUMB[0] * media.THUMB[1]
        n = int(size * part)
        return bytes([value] * n + [0] * (size - n))

    def test_static_and_repeated_screens_are_saved_once(self):
        a, b = self.frame(200), self.frame(90)
        thumbs = [(t, a if t < 50 or t >= 100 else b) for t in range(0, 150, 5)]
        self.assertEqual(media.pick_frames(thumbs), [0, 50])

    def test_someone_moving_on_camera_is_ignored(self):
        thumbs = [(t, self.frame(200, 0.5 if t % 10 else 0.65)) for t in range(0, 100, 5)]
        self.assertEqual(media.pick_frames(thumbs), [0])

    def test_new_text_on_a_similar_slide_is_saved(self):
        thumbs = [(t, self.frame(200, 0.5 if t < 50 else 0.52)) for t in range(0, 100, 5)]
        self.assertEqual(media.pick_frames(thumbs), [0, 50])

    def test_limit(self):
        thumbs = [(t * 10, self.frame(200, t / 40)) for t in range(1, 40)]
        self.assertEqual(len(media.pick_frames(thumbs, limit=5, threshold=0.01)), 5)


if __name__ == "__main__":
    unittest.main()
