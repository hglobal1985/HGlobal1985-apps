"""不用模型、不用顯示卡就能考的部分。打包時會先跑一次，沒過就不會打包成功。

自己跑：cd apps/asr-host && python3 -m unittest host.test_host
"""
import unittest

import numpy as np

from .clean import collapse, size, tidy, trouble
from .cut import LONGEST, lines, skips
from .units import missed, snap, units
from .who import link, pieces
from .who import tidy as tidy_people


class Cut(unittest.TestCase):
    def test_never_longer_than_thirty_seconds_and_nothing_lost(self):
        rng = np.random.default_rng(1)
        for _ in range(200):
            talk, t = [], 0.0
            for _ in range(60):
                t += float(rng.choice([0.2, 0.4, 0.8, 1.5, 5.0]))
                long = float(rng.uniform(0.3, 29))
                talk.append((round(t, 3), round(t + long, 3)))
                t += long
            out = lines(talk, [], t + 1)
            for a, b in out:
                self.assertLessEqual(b - a, LONGEST + 0.001)
            for a, b in talk:                                    # 每一句都完整在某一段裡
                self.assertTrue(any(x <= a and b <= y for x, y in out), (a, b))
            for (_, b), (a, _) in zip(out, out[1:]):             # 兩段不會疊在一起
                self.assertLessEqual(b, a)

    def test_cuts_at_the_longest_pause(self):
        talk = [(0, 10), (10.2, 21), (22.5, 26), (26.2, 29), (29.2, 40)]
        self.assertEqual(lines(talk, [], 40)[0], (0.0, 21.25))

    def test_long_silence_is_left_out(self):
        self.assertEqual(lines([(1, 5), (60, 65)], [], 70), [(0.75, 5.25), (59.75, 65.25)])

    def test_only_pure_music_is_skipped(self):
        music, speech = [0.9] * 8 + [0.9] * 8 + [0.0] * 4, [0.0] * 8 + [0.6] * 8 + [0.9] * 4
        self.assertEqual(skips(music, speech, 2, 40), [(0, 16)])      # 後面那 16 秒是配樂演講，要留
        self.assertEqual(skips([0.9] * 7, [0.0] * 7, 2, 14), [])      # 不到 15 秒不跳
        self.assertEqual(lines([(3, 5), (20, 25)], [(0, 16)], 30), [(19.75, 25.25)])


class Clean(unittest.TestCase):
    def test_hidden_marks_are_removed(self):
        self.assertEqual(tidy("language Chinese<asr_text>你\ue123好<|im_end|>\u200b 世界 "), "你好 世界")

    def test_size(self):
        self.assertEqual(size("我吃 Double X，3 顆。"), 6)

    def test_trouble(self):
        words = ["紐崔萊", "雅芝", "益之源"]
        self.assertIsNone(trouble("對對對對對，我今天要講紐崔萊", 5, words, False))
        self.assertEqual(trouble("謝謝" * 9, 20, words, False), "重複")
        self.assertEqual(trouble("一二三四五六七八九十" * 2 + "天地人", 1.5, words, False), "太快")
        self.assertEqual(trouble("紐崔萊 雅芝 益之源", 10, words, False), "照抄詞庫")
        self.assertIsNone(trouble("我們有紐崔萊、雅芝、益之源這三個很棒的牌子大家都用過", 10, words, False))
        self.assertEqual(trouble("好", 10, words, True), "太長")
        self.assertEqual(collapse("嗯" * 30 + "好"), "嗯好")


class Units(unittest.TestCase):
    def test_keeps_place_in_text(self):
        text = "我吃 Double X，don't停！Q10"
        found = units(text)
        self.assertEqual([w for _, w in found], ["我", "吃", "Double", "X", "don't", "停", "Q10"])
        self.assertTrue(all(text[i:i + len(w)] == w for i, w in found))
        self.assertEqual(units("，。！"), [])

    def test_first_word_moves_to_when_someone_speaks(self):
        talk = [(0.0, 2.0), (4.0, 6.0)]
        text = "你好。我們"
        found = snap(text, [[0, 1, 0.1, 0.5], [1, 1, 0.5, 1.9], [3, 1, 3.1, 3.1], [4, 1, 4.3, 4.6]], talk)
        self.assertEqual(found[2], [3, 1, 4.0, 4.0])
        text = "你好我們"                                        # Breeze 不加標點，就看離哪一邊近
        found = snap(text, [[0, 1, 0.1, 0.5], [1, 1, 2.3, 2.4], [2, 1, 3.6, 3.6], [3, 1, 4.3, 4.6]], talk)
        self.assertEqual([w[2] for w in found], [0.1, 2.0, 4.0, 4.3])

    def test_finds_a_sentence_nobody_wrote_down(self):
        talk = [(0.0, 2.0), (3.0, 5.0), (6.0, 6.5), (7.0, 9.0), (40.0, 45.0)]
        words = [[i, 1, t, t + 0.2] for i, t in enumerate([0.1, 0.4, 0.7, 1.0, 1.5, 3.1, 7.0, 7.3, 7.6, 8.2, 8.6])]
        self.assertEqual(missed(words, talk, 0, 30), [[3.0, 5.0]])      # 只有一個字被拉過去；半秒的、別段的不算


class Who(unittest.TestCase):
    def test_pieces_cover_everything(self):
        self.assertEqual(pieces(500, 600, 120), [(0.0, 500)])
        for total in (600, 700, 1100, 3600, 7321.5):
            found = pieces(total, 600, 120)
            self.assertEqual((found[0][0], found[-1][1]), (0.0, total))
            self.assertTrue(all(b[0] == a[1] - 120 for a, b in zip(found, found[1:])))
            self.assertTrue(all(b - a <= 720 for a, b in found))

    def person(self, voice, head=(), tail=()):
        v = None if voice is None else np.array(voice, float) / np.linalg.norm(voice)
        return {"voice": v, "talk": 10.0, "head": np.array(head, bool), "tail": np.array(tail, bool)}

    def test_overlap_wins_then_voice_then_new(self):
        people: list = []
        yes, no = [1] * 200, [0] * 200
        first = [self.person([1, 0, 0], tail=yes), self.person([0, 1, 0], tail=no)]
        link([], first, people)
        self.assertEqual([p["id"] for p in first], [0, 1])
        second = [self.person([0, 1, 0.1], no), self.person(None, yes), self.person([0, 0, 1], no)]
        link(first, second, people)
        self.assertEqual([p["id"] for p in second], [1, 0, 2])

    def test_two_people_in_one_part_never_become_one(self):
        people: list = []
        link([], [self.person([1, 0, 0])], people)
        now = [self.person([1, 0, 0]), self.person([1, 0.1, 0])]
        link([], now, people)
        self.assertEqual(sorted(p["id"] for p in now), [0, 1])

    def test_numbered_by_first_word(self):
        self.assertEqual(tidy_people([(5, 9, 7), (0, 2, 3), (2.2, 4, 3), (9.1, 9.2, 8)]),
                         [{"from": 0, "to": 4, "who": 1}, {"from": 5, "to": 9, "who": 2}])


if __name__ == "__main__":
    unittest.main()
